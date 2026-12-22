import { shuffle } from "../util";

export type Team = 0 | 1;
export const TEAM_NAMES = ["Red", "Blue"];
export const TEAM_COLORS = ["#d55", "#68d"];
export const TEAM_LIGHT = ["#fdd", "#dde8ff"];

export const WORD_MS = 10000;
export const REVEAL_MS = 2000;
export const BREAK_MS = 30000;
export const MAX_WORD_LEN = 40;
export const BANK_GROWTH = 2; // words added to a team's bank after each of its rounds

export type Phase = "lobby" | "setup" | "play" | "between" | "over";
export type Result = "right" | "wrong" | "time";

export type Player = {
    id: string;
    name: string;
    team: Team;
    ready: boolean;
    connected: boolean;
};

// Authoritative state, lives only on the host.
export type State = {
    players: Player[];
    phase: Phase;
    first: Team;
    // words[t] = words authored by team t, which the *other* team guesses.
    // The first bankSize[t] are in the bank; the rest are "future" words.
    words: [string[], string[]];
    bankSize: [number, number];
    teamReady: [boolean, boolean];
    round: number;
    active: Team;
    giverIdx: [number, number];
    cluegiver: string | null;
    options: string[];
    results: (Result | null)[];
    current: number | null;
    last: number | null;
    guesses: Record<string, number>;
    started: boolean;
    deadline: number | null;
    nextAt: number | null;
    skip: string[];
    winner: Team | null;
};

export type Action =
    | { t: "join"; name: string }
    | { t: "conn"; connected: boolean }
    | { t: "team"; team: Team }
    | { t: "ready"; ready: boolean }
    | { t: "add"; word: string }
    | { t: "del"; idx: number }
    | { t: "move"; idx: number; dir: -1 | 1 }
    | { t: "teamReady" }
    | { t: "start" }
    | { t: "guess"; idx: number }
    | { t: "skip" }
    | { t: "again" };

// What a single player is allowed to see.
export type View = {
    me: string;
    team: Team;
    players: Player[];
    phase: Phase;
    first: Team;
    round: number;
    active: Team;
    cluegiver: string | null;
    winner: Team | null;
    started: boolean;
    msLeft: number | null;
    word: string | null; // cluegiver only
    hasWord: boolean;
    options: string[] | null; // guessers only
    watch: { options: string[]; current: number | null; votes: number[] } | null; // passive team, during play
    results: (Result | null)[];
    last: number | null;
    myGuess: number | null;
    votes: number[]; // guessers only: how many teammates selected each option
    myWords: string[];
    banks: [string[], string[]] | null; // all words from both teams, revealed only once the game is over; the first need[t] were used
    cut: number;
    locked: number;
    editable: boolean;
    teamReady: [boolean, boolean];
    need: [number, number];
    skipCount: number;
    iSkip: boolean;
    teamSize: number;
};

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

export function newState(): State {
    return {
        players: [],
        phase: "lobby",
        first: 0,
        words: [[], []],
        bankSize: [3, 3],
        teamReady: [false, false],
        round: 0,
        active: 0,
        giverIdx: [0, 0],
        cluegiver: null,
        options: [],
        results: [],
        current: null,
        last: null,
        guesses: {},
        started: false,
        deadline: null,
        nextAt: null,
        skip: [],
        winner: null,
    };
}

const members = (s: State, t: Team) => s.players.filter((p) => p.team === t);

// Connected, non-cluegiver members of the active team.
const guessers = (s: State) =>
    members(s, s.active).filter((p) => p.connected && p.id !== s.cluegiver);

const futureCount = (s: State, t: Team) => Math.max(0, s.words[t].length - s.bankSize[t]);

function lockedFor(s: State, t: Team) {
    return s.phase === "setup" ? 0 : s.bankSize[t];
}

function canEdit(s: State, t: Team) {
    if (s.phase === "setup") return !s.teamReady[t];
    if (s.phase === "play") return t !== s.active;
    if (s.phase === "between") return true; // both teams may add words during the break
    return false;
}

function startGame(s: State) {
    s.phase = "setup";
    s.first = Math.random() < 0.5 ? 0 : 1;
    s.words = [[], []];
    s.teamReady = [false, false];
    s.giverIdx = [0, 0];
    s.winner = null;
    // The first team guesses a bank of 3 (written by the other team);
    // the other team will guess a bank of 4 in round 2.
    s.bankSize = [0, 0];
    s.bankSize[s.first] = 4;
    s.bankSize[1 - s.first] = 3;
}

function beginRound(s: State) {
    const g = s.active;
    const pool = s.words[1 - g].slice(0, s.bankSize[1 - g]);
    s.phase = "play";
    s.options = shuffle(pool);
    s.results = s.options.map(() => null);
    s.current = null;
    s.last = null;
    s.guesses = {};
    s.started = false;
    s.deadline = null;
    s.nextAt = null;
    s.skip = [];
    const all = members(s, g);
    const live = all.filter((p) => p.connected);
    const pool2 = live.length ? live : all;
    s.cluegiver = pool2[s.giverIdx[g] % pool2.length].id;
    s.giverIdx[g]++;
}

function pickNext(s: State, now: number) {
    const open = s.results.map((r, i) => (r === null ? i : -1)).filter((i) => i >= 0);
    s.current = open[Math.floor(Math.random() * open.length)];
    s.guesses = {};
    s.last = null;
    s.deadline = now + WORD_MS;
    s.nextAt = null;
}

function resolve(s: State, result: Result, now: number) {
    if (s.current === null) return;
    s.results[s.current] = result;
    s.last = s.current;
    s.current = null;
    s.deadline = null;
    s.guesses = {};
    // A single miss (wrong answer or timeout) ends the game; the other team wins.
    if (result !== "right") s.winner = (1 - s.active) as Team;
    s.nextAt = now + REVEAL_MS;
}

function afterReveal(s: State, now: number) {
    s.nextAt = null;
    if (s.winner !== null) {
        s.phase = "over";
        return;
    }
    const resolved = s.results.filter((r) => r !== null).length;
    if (resolved >= Math.min(s.round, s.options.length)) {
        s.phase = "between";
        s.deadline = now + BREAK_MS;
        s.skip = [];
        s.last = null;
    } else {
        pickNext(s, now);
    }
}

function endBetween(s: State) {
    const author = (1 - s.active) as Team;
    s.bankSize[author] = Math.min(s.words[author].length, s.bankSize[author] + BANK_GROWTH);
    s.active = author;
    s.round++;
    beginRound(s);
}

// One automatic transition. Returns true if something changed.
function step(s: State, now: number): boolean {
    switch (s.phase) {
        case "lobby": {
            const live = s.players.filter((p) => p.connected);
            const ok =
                live.length > 0 &&
                live.every((p) => p.ready) &&
                live.filter((p) => p.team === 0).length >= 2 &&
                live.filter((p) => p.team === 1).length >= 2;
            if (ok) {
                startGame(s);
                return true;
            }
            return false;
        }
        case "setup":
            if (s.teamReady[0] && s.teamReady[1]) {
                s.round = 1;
                s.active = s.first;
                beginRound(s);
                return true;
            }
            return false;
        case "play": {
            if (s.current !== null) {
                const gs = guessers(s);
                if (s.deadline !== null && now >= s.deadline) {
                    resolve(s, "time", now);
                    return true;
                }
                // A guess locks in only once every guesser has selected the same answer.
                if (gs.length && gs.every((p) => p.id in s.guesses)) {
                    const first = s.guesses[gs[0].id];
                    if (gs.every((p) => s.guesses[p.id] === first)) {
                        resolve(s, first === s.current ? "right" : "wrong", now);
                        return true;
                    }
                }
            } else if (s.nextAt !== null && now >= s.nextAt) {
                afterReveal(s, now);
                return true;
            }
            return false;
        }
        case "between": {
            const passive = members(s, (1 - s.active) as Team).filter((p) => p.connected);
            const allSkip =
                passive.length > 0 &&
                passive.every((p) => s.skip.includes(p.id)) &&
                futureCount(s, (1 - s.active) as Team) >= 2;
            if ((s.deadline !== null && now >= s.deadline) || allSkip) {
                endBetween(s);
                return true;
            }
            return false;
        }
        default:
            return false;
    }
}

function advance(s: State, now: number): boolean {
    let changed = false;
    for (let i = 0; i < 6 && step(s, now); i++) changed = true;
    return changed;
}

export function reduce(prev: State, a: Action, pid: string, now: number): State {
    const s = clone(prev);
    const me = s.players.find((p) => p.id === pid);
    switch (a.t) {
        case "join":
            if (me) {
                me.connected = true;
            } else if (s.phase === "lobby") {
                const count = (t: Team) => members(s, t).length;
                s.players.push({
                    id: pid,
                    name: a.name.trim().slice(0, 16) || "Player",
                    team: count(0) <= count(1) ? 0 : 1,
                    ready: false,
                    connected: true,
                });
            }
            break;
        case "conn":
            if (!me) break;
            if (s.phase === "lobby" && !a.connected) {
                s.players = s.players.filter((p) => p.id !== pid);
            } else {
                me.connected = a.connected;
            }
            break;
        case "team":
            if (me && s.phase === "lobby") {
                me.team = a.team;
                me.ready = false;
            }
            break;
        case "ready":
            if (me && s.phase === "lobby") me.ready = a.ready;
            break;
        case "add": {
            if (!me || !canEdit(s, me.team)) break;
            const w = a.word.trim().replace(/\s+/g, " ").slice(0, MAX_WORD_LEN);
            const list = s.words[me.team];
            if (w && !list.some((x) => x.toLowerCase() === w.toLowerCase())) list.push(w);
            break;
        }
        case "del": {
            if (!me || !canEdit(s, me.team)) break;
            const list = s.words[me.team];
            if (a.idx >= lockedFor(s, me.team) && a.idx < list.length) list.splice(a.idx, 1);
            break;
        }
        case "move": {
            if (!me || !canEdit(s, me.team)) break;
            const list = s.words[me.team];
            const lock = lockedFor(s, me.team);
            const j = a.idx + a.dir;
            if (a.idx >= lock && j >= lock && a.idx < list.length && j < list.length) {
                [list[a.idx], list[j]] = [list[j], list[a.idx]];
            }
            break;
        }
        case "teamReady":
            if (me && s.phase === "setup" && s.words[me.team].length >= s.bankSize[me.team]) {
                s.teamReady[me.team] = true;
            }
            break;
        case "start":
            if (s.phase === "play" && pid === s.cluegiver && !s.started) {
                s.started = true;
                pickNext(s, now);
            }
            break;
        case "guess":
            if (
                me &&
                s.phase === "play" &&
                s.current !== null &&
                me.team === s.active &&
                pid !== s.cluegiver &&
                s.results[a.idx] === null
            ) {
                s.guesses[pid] = a.idx;
            }
            break;
        case "skip":
            if (me && s.phase === "between" && me.team !== s.active) {
                s.skip = s.skip.includes(pid) ? s.skip.filter((x) => x !== pid) : [...s.skip, pid];
            }
            break;
        case "again":
            if (s.phase === "over") {
                const keep = s.players.filter((p) => p.connected).map((p) => ({ ...p, ready: false }));
                return { ...newState(), players: keep };
            }
            break;
    }
    advance(s, now);
    return s;
}

// Returns the same object if nothing was due.
export function tick(prev: State, now: number): State {
    const s = clone(prev);
    return advance(s, now) ? s : prev;
}

export function viewFor(s: State, pid: string, now: number): View {
    const me = s.players.find((p) => p.id === pid)!;
    const team = me.team;
    const isGiver = s.cluegiver === pid;
    const inPlay = s.phase === "play";
    const votes = s.options.map((_, i) => guessers(s).filter((p) => s.guesses[p.id] === i).length);
    return {
        me: pid,
        team,
        players: s.players,
        phase: s.phase,
        first: s.first,
        round: s.round,
        active: s.active,
        cluegiver: s.cluegiver,
        winner: s.winner,
        started: s.started,
        msLeft: s.deadline !== null ? s.deadline - now : null,
        word: inPlay && isGiver && s.current !== null ? s.options[s.current] : null,
        hasWord: s.current !== null,
        options: inPlay && team === s.active && !isGiver ? s.options : null,
        watch: inPlay && team !== s.active ? { options: s.options, current: s.current, votes } : null,
        results: s.results,
        last: s.last,
        myGuess: s.guesses[pid] ?? null,
        votes: inPlay && team === s.active && !isGiver ? votes : [],
        myWords: s.words[team],
        banks: s.phase === "over" ? s.words : null,
        cut: s.bankSize[team],
        locked: lockedFor(s, team),
        editable: canEdit(s, team),
        teamReady: s.teamReady,
        need: s.bankSize,
        skipCount: s.skip.length,
        iSkip: s.skip.includes(pid),
        teamSize: members(s, team).filter((p) => p.connected).length,
    };
}
