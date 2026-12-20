import { CSSProperties, ReactNode, useEffect, useState } from "react";
import { TEAM_COLORS, TEAM_LIGHT, TEAM_NAMES, Team } from "./game";

export const note = (bg: string, extra?: CSSProperties): CSSProperties => ({
    background: bg,
    boxShadow: "2px 2px 2px #000",
    padding: "0.75rem",
    color: "#222",
    boxSizing: "border-box",
    ...extra,
});

export const btnStyle = (bg = "#ff8", disabled?: boolean, extra?: CSSProperties): CSSProperties => ({
    ...note(bg),
    border: "none",
    padding: "0.8rem 1.2rem",
    fontSize: "1.2rem",
    fontWeight: "bold",
    cursor: disabled ? "default" : "pointer",
    opacity: disabled ? 0.5 : 1,
    fontFamily: "inherit",
    ...extra,
});

export function Button({
    children,
    onClick,
    bg,
    disabled,
    style,
}: {
    children: ReactNode;
    onClick?: () => void;
    bg?: string;
    disabled?: boolean;
    style?: CSSProperties;
}) {
    return (
        <button disabled={disabled} onClick={onClick} style={btnStyle(bg, disabled, style)}>
            {children}
        </button>
    );
}

export function Page({ children }: { children: ReactNode }) {
    return (
        <div
            style={{
                maxWidth: 600,
                width: "92%",
                margin: "0 auto",
                padding: "1rem 0 3rem 0",
                display: "flex",
                flexDirection: "column",
                gap: "1rem",
                boxSizing: "border-box",
            }}
        >
            {children}
        </div>
    );
}

// Re-renders on an interval so countdowns stay live.
export function useNow(ms = 100) {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        const t = setInterval(() => setNow(Date.now()), ms);
        return () => clearInterval(t);
    }, [ms]);
    return now;
}

export function TimerBar({ left, total, team }: { left: number; total: number; team: Team }) {
    const frac = Math.max(0, Math.min(1, left / total));
    return (
        <div style={{ background: "#0004", height: "1.2rem", boxShadow: "2px 2px 2px #000" }}>
            <div
                style={{
                    width: `${frac * 100}%`,
                    height: "100%",
                    background: TEAM_COLORS[team],
                    transition: "width 0.1s linear",
                }}
            />
        </div>
    );
}

export function TeamTag({ team, children }: { team: Team; children?: ReactNode }) {
    return (
        <div style={note(TEAM_COLORS[team], { color: "#fff", fontWeight: "bold", textAlign: "center" })}>
            {children ?? TEAM_NAMES[team]}
        </div>
    );
}

export { TEAM_COLORS, TEAM_LIGHT, TEAM_NAMES };
