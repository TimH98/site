import { FormEvent, useEffect, useState } from "react";
import QRCode from "qrcode";
import { Action, BANK_GROWTH, BREAK_MS, TEAM_COLORS, TEAM_LIGHT, TEAM_NAMES, Team, View, WORD_MS } from "./game";
import { Button, note, Page, TeamTag, TimerBar, useNow } from "./ui";

type Send = (a: Action) => void;

export function joinUrl(hostId: string) {
    return `${window.location.href.split("#")[0]}#/whosonfirst?join=${hostId}`;
}

/* ---------- Lobby ---------- */

export function Lobby({ view, send, hostId, isHost }: { view: View; send: Send; hostId: string | null; isHost: boolean }) {
    const [qr, setQr] = useState("");
    useEffect(() => {
        if (isHost && hostId) {
            QRCode.toDataURL(joinUrl(hostId), { margin: 1, width: 280 }).then(setQr, () => { });
        }
    }, [isHost, hostId]);
    const me = view.players.find((p) => p.id === view.me)!;

    return (
        <Page>
            <div style={{ display: "flex", gap: "1rem" }}>
                {([0, 1] as Team[]).map((t) => (
                    <div key={t} style={{ flex: 1, display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                        <TeamTag team={t} />
                        <div style={note(TEAM_LIGHT[t], { minHeight: "6rem", display: "flex", flexDirection: "column", gap: "0.4rem" })}>
                            {view.players
                                .filter((p) => p.team === t)
                                .map((p) => (
                                    <div key={p.id} style={{ display: "flex", justifyContent: "space-between", fontWeight: p.id === view.me ? "bold" : "normal" }}>
                                        <span>{p.name}</span>
                                        <span>{p.ready ? "✓" : ""}</span>
                                    </div>
                                ))}
                        </div>
                        {me.team === t && <Button bg={TEAM_COLORS[t]} onClick={() => send({ t: "team", team: t === 0 ? 1 : 0 })}>{t === 0 ? "→" : "←"}</Button>}
                    </div>
                ))}
            </div>
            <Button bg={me.ready ? "#8d8" : "#ff8"} onClick={() => send({ t: "ready", ready: !me.ready })}>
                {me.ready ? "✓ Ready" : "Ready"}
            </Button>
            {isHost && hostId && (
                <div style={{ ...note("#fff"), alignSelf: "center", textAlign: "center" }}>
                    {qr && <img src={qr} alt="Join QR code" style={{ width: 240, height: 240, display: "block" }} />}
                    <div style={{ fontWeight: "bold", letterSpacing: "0.2em" }}>{hostId.replace("wof-", "")}</div>
                </div>
            )}
        </Page>
    );
}

/* ---------- Word list editing ---------- */

const iconBtn = (disabled?: boolean) => ({
    border: "none",
    background: "#0002",
    fontSize: "1.1rem",
    width: "2.2rem",
    height: "2.2rem",
    cursor: disabled ? "default" : "pointer",
    opacity: disabled ? 0.3 : 1,
});

export function WordEditor({ view, send, nextLabel = "Next Round" }: { view: View; send: Send; nextLabel?: string }) {
    const [text, setText] = useState("");
    const { myWords: words, locked, cut, editable } = view;
    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (!text.trim()) return;
        send({ t: "add", word: text });
        setText("");
    };
    return (
        <div style={note(TEAM_LIGHT[view.team], { display: "flex", flexDirection: "column", gap: "0.4rem" })}>
            {editable && (
                <form onSubmit={submit} style={{ display: "flex", gap: "0.5rem" }}>
                    <input
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                        maxLength={30}
                        autoComplete="off"
                        autoCapitalize="none"
                        style={{ flex: 1, minWidth: 0, fontSize: "1.1rem", padding: "0.4rem", border: "none", boxShadow: "inset 1px 1px 3px #0008" }}
                    />
                    <Button bg="#ff8" style={{ padding: "0 1rem" }}>
                        +
                    </Button>
                </form>
            )}
            {words.map((w, i) => {
                return (
                    <div key={w}>
                        {i === cut && i > 0 && <Divider label={nextLabel} />}
                        {i === cut + BANK_GROWTH && <Divider />}
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "0.3rem",
                                opacity: i < locked ? 0.6 : 1,
                            }}
                        >
                            <span style={{ flex: 1, fontSize: "1.1rem", fontWeight: "bold" }}>{w}</span>
                            {editable && i >= locked && (
                                <>
                                    <button style={iconBtn(i === locked)} disabled={i === locked} onClick={() => send({ t: "move", idx: i, dir: -1 })}>↑</button>
                                    <button style={iconBtn(i === words.length - 1)} disabled={i === words.length - 1} onClick={() => send({ t: "move", idx: i, dir: 1 })}>↓</button>
                                    <button style={iconBtn()} onClick={() => send({ t: "del", idx: i })}>✕</button>
                                </>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function Divider({ label }: { label?: string }) {
    const line = <div style={{ flex: 1, borderTop: "2px dashed #0006" }} />;
    return (
        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", margin: "0.4rem 0", fontSize: "0.75rem", color: "#000a" }}>
            {line}
            {label && (
                <>
                    {label}
                    {line}
                </>
            )}
        </div>
    );
}

function Follow({ view }: { view: View }) {
    const w = view.watch;
    if (!w) return null;
    return (
        <div style={note("#fff", { display: "flex", flexDirection: "column", gap: "0.4rem" })}>
            <div style={{ fontWeight: "bold", textAlign: "center" }}>{view.players.find((p) => p.id === view.cluegiver)?.name ?? TEAM_NAMES[view.active]}'s turn</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.4rem" }}>
                {w.options.map((o, i) => {
                    const res = view.results[i];
                    return (
                        <div
                            key={o}
                            style={{
                                padding: "0.5rem 0.4rem",
                                textAlign: "center",
                                wordBreak: "break-word",
                                fontWeight: "bold",
                                background: res === "right" ? "#cfc" : res ? "#ccc" : TEAM_LIGHT[view.active],
                                opacity: res ? 0.7 : 1,
                                position: "relative",
                            }}
                        >
                            {!res && w.votes[i] > 0 && (
                                <span style={{ position: "absolute", top: 2, right: 6, fontSize: "0.8rem" }}>{w.votes[i]}</span>
                            )}
                            {res ? (res === "right" ? "✓ " : "✗ ") : ""}
                            {o}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

/* ---------- Setup ---------- */

export function Setup({ view, send }: { view: View; send: Send }) {
    const need = view.need[view.team];
    const ready = view.teamReady[view.team];
    return (
        <Page>
            <TeamTag team={view.team}>
                {TEAM_NAMES[view.team]} {view.myWords.length}/{need}
            </TeamTag>
            <WordEditor view={view} send={send} />
            <Button
                bg={ready ? "#8d8" : "#ff8"}
                disabled={ready || view.myWords.length < need}
                onClick={() => send({ t: "teamReady" })}
            >
                {ready ? "✓ Ready" : "Ready"}
            </Button>
        </Page>
    );
}

/* ---------- Play ---------- */

function TeamBar({ view }: { view: View }) {
    return (
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "stretch" }}>
            {([0, 1] as Team[]).map((t) => (
                <div
                    key={t}
                    style={{
                        ...note(TEAM_COLORS[t], { color: "#fff", fontWeight: "bold", fontSize: "1.4rem", textAlign: "center", flex: 1 }),
                        transform: view.active === t ? "translate(0, 6px)" : undefined,
                        outline: view.team === t ? "3px solid #fff" : undefined,
                    }}
                >
                    {TEAM_NAMES[t]}
                </div>
            ))}
        </div>
    );
}

function Clock({ view, viewAt, total }: { view: View; viewAt: number; total: number }) {
    const now = useNow();
    const left = (view.msLeft ?? 0) - (now - viewAt);
    return <TimerBar left={left} total={total} team={view.active} />;
}

export function Play({ view, viewAt, send }: { view: View; viewAt: number; send: Send }) {
    const isGiver = view.cluegiver === view.me;
    const passive = view.team !== view.active;
    const lastRes = view.last !== null ? view.results[view.last] : null;
    const verdict = lastRes ? (lastRes === "right" ? { text: "Correct", color: "#2a2" } : { text: "Incorrect", color: "#c22" }) : null;
    let body;

    if (passive) {
        body = (
            <>
                <WordEditor view={view} send={send} />
                <Follow view={view} />
            </>
        );
    } else if (isGiver) {
        body = !view.started ? (
            <Button bg={TEAM_LIGHT[view.team]} onClick={() => send({ t: "start" })} style={{ padding: "3rem 0", fontSize: "2rem" }}>
                ▶
            </Button>
        ) : (
            <div style={note("#fff", { textAlign: "center", padding: "3rem 0.5rem", fontSize: "2.4rem", fontWeight: "bold", minHeight: "8rem", wordBreak: "break-word" })}>
                {view.word ?? (verdict ? <span style={{ color: verdict.color }}>{verdict.text}</span> : "…")}
            </div>
        );
    } else {
        body = (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                {view.options!.map((o, i) => {
                    const res = view.results[i];
                    const used = res !== null;
                    const mine = view.myGuess === i;
                    return (
                        <Button
                            key={o}
                            bg={used ? "#aaa" : mine ? "#8d8" : TEAM_LIGHT[view.team]}
                            disabled={used || !view.hasWord}
                            onClick={() => send({ t: "guess", idx: i })}
                            style={{
                                padding: "1.2rem 0.4rem",
                                opacity: used ? 0.55 : 1,
                                outline: view.last === i ? `3px solid ${res === "right" ? "#2a2" : "#c22"}` : undefined,
                                wordBreak: "break-word",
                                position: "relative",
                            }}
                        >
                            {!used && view.votes[i] > 0 && (
                                <span style={{ position: "absolute", top: 4, right: 8, fontSize: "0.85rem", fontWeight: "bold" }}>
                                    {view.votes[i]}
                                </span>
                            )}
                            {used ? (res === "right" ? "✓ " : "✗ ") : ""}
                            {o}
                        </Button>
                    );
                })}
            </div>
        );
    }

    return (
        <Page>
            <TeamBar view={view} />
            {view.hasWord && <Clock view={view} viewAt={viewAt} total={WORD_MS} />}
            {body}
        </Page>
    );
}

export function Between({ view, viewAt, send }: { view: View; viewAt: number; send: Send }) {
    const passive = view.team !== view.active;
    const future = view.myWords.length - view.cut;
    return (
        <Page>
            <TeamBar view={view} />
            {!passive && (
                <div style={note("#fff", { textAlign: "center", fontWeight: "bold" })}>
                    Waiting for {TEAM_NAMES[view.team === 0 ? 1 : 0]} team to add words
                </div>
            )}
            <Clock view={view} viewAt={viewAt} total={BREAK_MS} />
            {/* The active team's next bank is already fixed, so new words they add land in the round after next. */}
            <WordEditor view={view} send={send} nextLabel={passive ? "Next Round" : "Round After Next"} />
            {passive && (
                <Button
                    bg={view.iSkip ? "#8d8" : "#ff8"}
                    disabled={future < 2 && !view.iSkip}
                    onClick={() => send({ t: "skip" })}
                >
                    {view.iSkip ? "✓ " : ""}Skip {view.skipCount}/{view.teamSize}
                </Button>
            )}
        </Page>
    );
}

export function Over({ view, send }: { view: View; send: Send }) {
    return (
        <Page>
            <TeamTag team={view.winner!}>
                {TEAM_NAMES[view.winner!]} wins! {view.winner === view.team ? "🏆" : ""}
            </TeamTag>
            {view.banks && (
                <div style={{ display: "flex", gap: "0.5rem", alignItems: "flex-start" }}>
                    {([0, 1] as Team[]).map((t) => (
                        <div key={t} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                            <TeamTag team={t}>{TEAM_NAMES[t]}'s words</TeamTag>
                            {view.banks![t].map((w, i) => {
                                const used = i < view.need[t];
                                return (
                                    <div
                                        key={i}
                                        style={note(used ? TEAM_LIGHT[t] : "#ddd", {
                                            textAlign: "center",
                                            wordBreak: "break-word",
                                            opacity: used ? 1 : 0.6,
                                            fontStyle: used ? undefined : "italic",
                                        })}
                                    >
                                        {w}
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                </div>
            )}
            <Button onClick={() => send({ t: "again" })}>Play Again</Button>
        </Page>
    );
}
