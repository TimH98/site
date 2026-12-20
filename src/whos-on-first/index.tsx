import { FormEvent, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Mode, useGame } from "./net";
import { Between, Lobby, Over, Play, Setup } from "./screens";
import { Button, note, Page } from "./ui";

function readName() {
    try {
        return localStorage.getItem("wof-name") || "";
    } catch {
        return "";
    }
}

function Entry({ joining, onSubmit }: { joining: boolean; onSubmit: (name: string) => void }) {
    const [name, setName] = useState(readName());
    const submit = (e: FormEvent) => {
        e.preventDefault();
        const n = name.trim();
        if (!n) return;
        try {
            localStorage.setItem("wof-name", n);
        } catch {}
        onSubmit(n);
    };
    return (
        <Page>
            <form onSubmit={submit} style={{ ...note("#ff8"), display: "flex", flexDirection: "column", gap: "1rem" }}>
                <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={16}
                    autoFocus
                    autoComplete="off"
                    style={{ fontSize: "1.4rem", padding: "0.5rem", border: "none", boxShadow: "inset 1px 1px 3px #0008" }}
                />
                <Button bg="#fff" disabled={!name.trim()}>
                    {joining ? "Join" : "Host"}
                </Button>
            </form>
        </Page>
    );
}

function Session({ mode, name }: { mode: Mode; name: string }) {
    const { status, hostId, view, viewAt, send, retry } = useGame(mode, name);

    if (status === "rejected") {
        return <Page><div style={note("#fcc", { textAlign: "center" })}>Game already started</div></Page>;
    }
    if (!view) {
        return (
            <Page>
                <div style={note("#ff8", { textAlign: "center", fontWeight: "bold" })}>
                    {status === "error" ? "Connection failed" : status === "closed" ? "Disconnected" : "…"}
                </div>
                {(status === "error" || status === "closed") && <Button onClick={retry}>↻</Button>}
            </Page>
        );
    }

    let screen;
    switch (view.phase) {
        case "lobby":
            screen = <Lobby view={view} send={send} hostId={hostId} isHost={mode.kind === "host"} />;
            break;
        case "setup":
            screen = <Setup view={view} send={send} />;
            break;
        case "play":
            screen = <Play view={view} viewAt={viewAt} send={send} />;
            break;
        case "between":
            screen = <Between view={view} viewAt={viewAt} send={send} />;
            break;
        default:
            screen = <Over view={view} send={send} />;
    }
    return (
        <>
            {status === "closed" && (
                <Page>
                    <Button bg="#fcc" onClick={retry}>Disconnected ↻</Button>
                </Page>
            )}
            {screen}
        </>
    );
}

export default function WhosOnFirst() {
    const [params] = useSearchParams();
    const joinId = params.get("join");
    const [name, setName] = useState<string | null>(null);

    // Mode is fixed once a name is entered, so later URL changes can't tear down the session.
    const [mode, setMode] = useState<Mode | null>(null);
    if (name === null || mode === null) {
        return (
            <Entry
                joining={!!joinId}
                onSubmit={(n) => {
                    setMode(joinId ? { kind: "join", hostId: joinId } : { kind: "host" });
                    setName(n);
                }}
            />
        );
    }
    return <Session mode={mode} name={name} />;
}
