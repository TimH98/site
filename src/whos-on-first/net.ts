import { useCallback, useEffect, useRef, useState } from "react";
import Peer, { DataConnection } from "peerjs";
import { Action, newState, reduce, State, tick, View, viewFor } from "./game";

export type Mode = { kind: "host" } | { kind: "join"; hostId: string };
export type Status = "connecting" | "connected" | "closed" | "rejected" | "error";

const PREFIX = "wof-";
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

// Stable per-tab identity so a dropped player can rejoin as themselves.
function playerId(): string {
    try {
        let id = sessionStorage.getItem("wof-id");
        if (!id) {
            id = Math.random().toString(36).slice(2, 10);
            sessionStorage.setItem("wof-id", id);
        }
        return id;
    } catch {
        return Math.random().toString(36).slice(2, 10);
    }
}

export type Game = {
    status: Status;
    hostId: string | null;
    view: View | null;
    viewAt: number; // local time the view arrived, for timer math
    send: (a: Action) => void;
    retry: () => void;
};

export function useGame(mode: Mode, name: string): Game {
    const [status, setStatus] = useState<Status>("connecting");
    const [hostId, setHostId] = useState<string | null>(mode.kind === "join" ? mode.hostId : null);
    const [view, setView] = useState<View | null>(null);
    const [viewAt, setViewAt] = useState(0);
    const [attempt, setAttempt] = useState(0);
    const sendRef = useRef<(a: Action) => void>(() => {});
    const modeKey = mode.kind === "join" ? mode.hostId : "host";

    useEffect(() => {
        const me = playerId();
        let peer: Peer | null = null;
        let dead = false;
        let timer: ReturnType<typeof setInterval> | undefined;
        setStatus("connecting");

        const show = (v: View) => {
            setView(v);
            setViewAt(Date.now());
        };

        if (mode.kind === "host") {
            let state: State = newState();
            const conns = new Map<string, DataConnection>();

            const broadcast = () => {
                const now = Date.now();
                if (state.players.some((p) => p.id === me)) show(viewFor(state, me, now));
                conns.forEach((c, pid) => {
                    if (c.open && state.players.some((p) => p.id === pid)) {
                        c.send({ t: "view", view: viewFor(state, pid, now) });
                    }
                });
            };
            const apply = (a: Action, pid: string) => {
                state = reduce(state, a, pid, Date.now());
                broadcast();
            };
            sendRef.current = (a) => apply(a, me);

            const create = (tries: number) => {
                let code = "";
                for (let i = 0; i < 4; i++) {
                    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
                }
                const p = new Peer(PREFIX + code);
                peer = p;
                p.on("open", (id) => {
                    if (dead) return;
                    setHostId(id);
                    setStatus("connected");
                    apply({ t: "join", name }, me);
                    timer = setInterval(() => {
                        const next = tick(state, Date.now());
                        if (next !== state) {
                            state = next;
                            broadcast();
                        }
                    }, 250);
                });
                p.on("error", (e: any) => {
                    if (dead) return;
                    if (e.type === "unavailable-id" && tries < 5) {
                        p.destroy();
                        create(tries + 1);
                    } else {
                        setStatus("error");
                    }
                });
                p.on("connection", (conn) => {
                    let pid: string | null = null;
                    conn.on("data", (msg: any) => {
                        if (msg.t === "join") {
                            pid = String(msg.id);
                            state = reduce(state, { t: "join", name: String(msg.name || "") }, pid, Date.now());
                            if (!state.players.some((p) => p.id === pid)) {
                                conn.send({ t: "rejected" });
                                return;
                            }
                            conns.get(pid)?.close();
                            conns.set(pid, conn);
                            broadcast();
                        } else if (msg.t === "act" && pid) {
                            apply(msg.action as Action, pid);
                        }
                    });
                    conn.on("close", () => {
                        if (pid && conns.get(pid) === conn) {
                            conns.delete(pid);
                            apply({ t: "conn", connected: false }, pid);
                        }
                    });
                });
            };
            create(0);
        } else {
            const p = new Peer();
            peer = p;
            p.on("open", () => {
                if (dead) return;
                const conn = p.connect(mode.hostId, { reliable: true });
                sendRef.current = (action) => {
                    if (conn.open) conn.send({ t: "act", action });
                };
                conn.on("open", () => {
                    setStatus("connected");
                    conn.send({ t: "join", id: me, name });
                });
                conn.on("data", (msg: any) => {
                    if (msg.t === "view") show(msg.view);
                    else if (msg.t === "rejected") setStatus("rejected");
                });
                conn.on("close", () => !dead && setStatus((s) => (s === "rejected" ? s : "closed")));
            });
            p.on("error", () => !dead && setStatus("error"));
        }

        return () => {
            dead = true;
            if (timer) clearInterval(timer);
            peer?.destroy();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [modeKey, name, attempt]);

    const send = useCallback((a: Action) => sendRef.current(a), []);
    const retry = useCallback(() => setAttempt((n) => n + 1), []);
    return { status, hostId, view, viewAt, send, retry };
}
