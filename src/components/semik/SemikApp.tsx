"use client";

/* =====================================================================
   СЕМИК И ЖИВОЙ САД — ЭКРАН ИГРЫ
   Соединяет ядро (src/semik), рисование, управление, звук и сохранение.
   Игра живёт в ref-ах и рисуется каждый кадр; React отвечает за меню и табло.
   ===================================================================== */

import { useCallback, useEffect, useRef, useState } from "react";
import "../game/game.css";
import "./semik.css";
import { BIOMES, getBiome } from "@/semik/config/biomes";
import { CREATURES, OOPS, getCreature } from "@/semik/config/creatures";
import { LEVELS, getLevel, levelNo } from "@/semik/config/levels";
import { DT, newGame, restore, semikPos, shownPercent, snapshot, step, tamedCount, type GameState } from "@/semik/engine";
import { EMPTY_SEMIK, befriend, finish, keepGarden, loadSemik, meet, nextLevel, writeSemik, type SemikSave } from "@/semik/save";
import { Assets } from "./assets";
import { AudioManager } from "./audio";
import { InputManager, type Stick } from "./input";
import { GardenRenderer } from "./renderer";

type Phase = "map" | "play" | "paused" | "won" | "admire";

const WIN_CARD_MS = 2600;
const isPhone = () => window.matchMedia("(max-width: 760px), (max-height: 520px)").matches;

/** картинка спрайта для меню и коллекции */
function Pic({ id, size, phase = 0, dark }: { id: string; size: number; phase?: number; dark?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const k = Math.min(2, window.devicePixelRatio || 1);
    const a = new Assets();
    a.setScale(size * k);
    const b = a.get(id, phase);
    if (!b) return;
    cv.width = cv.height = size * k;
    const g = cv.getContext("2d")!;
    const z = (size * k) / Math.max(b.w, b.h);
    g.drawImage(b.img, (cv.width - b.w * z) / 2, (cv.height - b.h * z) / 2, b.w * z, b.h * z);
    if (dark) {
      g.globalCompositeOperation = "source-in";
      g.fillStyle = "#cfc6b6";
      g.fillRect(0, 0, cv.width, cv.height);
    }
  }, [id, size, phase, dark]);
  return <canvas ref={ref} style={{ width: size, height: size }} aria-hidden="true" />;
}

const SoundIcon = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
    {on ? <path d="M15 9c1.6 1.7 1.6 4.3 0 6M17.6 6.6c3 3 3 7.8 0 10.8" /> : <path d="M15.5 9.5l5 5M20.5 9.5l-5 5" />}
  </svg>
);
const PauseIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9 6.5v11M15 6.5v11" strokeWidth="3.2" />
  </svg>
);

export default function SemikApp() {
  const [save, setSaveState] = useState<SemikSave>(EMPTY_SEMIK);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<"garden" | "friends">("garden");
  const [phase, setPhaseState] = useState<Phase>("map");
  const [hud, setHud] = useState({ level: LEVELS[0].id, pct: 0, tamed: 0, all: 0 });
  const [toast, setToast] = useState<string | null>(null);
  const [stick, setStick] = useState<Stick | null>(null);
  const [newFriends, setNewFriends] = useState<string[]>([]);
  const [replay, setReplay] = useState<string | null>(null);

  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const game = useRef<GameState | null>(null);
  const view = useRef<GardenRenderer | null>(null);
  const keys = useRef<InputManager | null>(null);
  const assets = useRef<Assets | null>(null);
  const audio = useRef<AudioManager | null>(null);
  const saveRef = useRef(save);
  const phaseRef = useRef<Phase>("map");
  const toastT = useRef(0);
  const winT = useRef(0);

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);
  /** сохранение пишется сразу — закрыть вкладку можно в любой момент */
  const setSave = useCallback((f: (s: SemikSave) => SemikSave) => {
    saveRef.current = f(saveRef.current);
    writeSemik(saveRef.current);
    setSaveState(saveRef.current);
  }, []);
  const say = useCallback((text: string, ms = 2600) => {
    setToast(text);
    window.clearTimeout(toastT.current);
    toastT.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  useEffect(() => {
    saveRef.current = loadSemik();
    setSaveState(saveRef.current);
    audio.current = new AudioManager();
    audio.current.set(saveRef.current.settings.sound, saveRef.current.settings.volume);
    assets.current = new Assets();
    setReady(true);
    return () => {
      audio.current?.destroy();
      window.clearTimeout(toastT.current);
      window.clearTimeout(winT.current);
    };
  }, []);

  const store = useCallback(() => {
    const s = game.current;
    if (s) setSave((v) => keepGarden(v, snapshot(s), shownPercent(s)));
  }, [setSave]);

  const showHud = useCallback(() => {
    const s = game.current;
    if (!s) return;
    const next = { level: s.level.id, pct: shownPercent(s), tamed: tamedCount(s), all: s.creatures.length };
    setHud((h) => (h.level === next.level && h.pct === next.pct && h.tamed === next.tamed && h.all === next.all ? h : next));
  }, []);

  /* ---------- вход в сад и выход ---------- */
  const enter = useCallback(
    (id: string, fresh = false) => {
      window.clearTimeout(winT.current);
      const kept = fresh ? null : saveRef.current.gardens[id];
      const old = kept && restore(kept);
      const box = stage.current?.getBoundingClientRect();
      const portrait = isPhone() ? window.innerHeight > window.innerWidth : !!box && box.height > box.width;
      game.current = old || newGame(id, { portrait });
      setReplay(null);
      setNewFriends([]);
      setToast(null);
      setSave((v) => meet(v, Object.keys(getLevel(id).creatures)));
      store();
      showHud();
      const a = audio.current!;
      a.unlock();
      a.ambience(game.current.biome);
      setPhase(old?.won ? "admire" : "play");
      if (!saveRef.current.done.length && !old) say("Выйдите из сада, обведите кусочек поляны и вернитесь: внутри всё зацветёт", 9000);
    },
    [say, setPhase, setSave, showHud, store],
  );

  const toMap = useCallback(() => {
    window.clearTimeout(winT.current);
    if (game.current) store();
    audio.current?.ambience(null);
    setToast(null);
    setPhase("map");
  }, [setPhase, store]);

  const pause = useCallback(() => {
    if (phaseRef.current !== "play") return;
    keys.current?.reset();
    store();
    audio.current?.sleep();
    setPhase("paused");
  }, [setPhase, store]);
  const resume = useCallback(() => {
    audio.current?.unlock();
    setPhase("play");
  }, [setPhase]);

  /* ---------- игровой цикл ---------- */
  const inGarden = phase !== "map" && tab === "garden";
  const levelKey = hud.level;
  useEffect(() => {
    if (!inGarden || !canvas.current || !game.current) return;
    const r = (view.current = new GardenRenderer(canvas.current, assets.current!));
    const im = (keys.current = new InputManager({
      el: canvas.current,
      mode: () => saveRef.current.settings.control,
      active: () => phaseRef.current === "play" || phaseRef.current === "admire",
      toCell: (x, y) => r.toCell(x, y),
      hero: () => semikPos(game.current!),
      onStick: setStick,
    }));
    let shown: GameState | null = null;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const said = new Set<string>();

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const s = game.current!;
      if (s !== shown) {
        shown = s;
        said.clear();
        im.reset();
        r.attach(s);
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      if (phaseRef.current !== "paused") r.pace(now - last);
      last = now;
      const ph = phaseRef.current;
      if (ph !== "paused") {
        acc += dt;
        im.update();
        while (acc >= DT) {
          acc -= DT;
          step(s, im.input);
        }
        if (s.events.length) {
          const a = audio.current!;
          r.handle(s.events);
          let keep = false;
          for (const e of s.events) {
            if (e.t === "sprout") a.play("sprout", e.n);
            else if (e.t === "bloom") {
              a.play("bloom", e.cells.length);
              keep = true;
              if (e.cells.length > 3) setToast(null);
              // свайп не должен уводить дальше: сад вырос — Семик остановился
              if (saveRef.current.settings.control === "swipe") im.reset();
            } else if (e.t === "tame") {
              a.play("tame");
              const first = !saveRef.current.friends[e.id];
              setSave((v) => befriend(v, e.id));
              if (first) {
                setNewFriends((f) => (f.includes(e.id) ? f : [...f, e.id]));
                if (!s.won) say(`Новый друг: ${getCreature(e.id).name}!`);
              }
            } else if (e.t === "wilt") {
              a.play("wilt");
              im.reset();
              const kind = getCreature(e.by).kind;
              if (!said.has(kind)) say(OOPS[kind]);
              said.add(kind);
            } else if (e.t === "wet") {
              a.play("wet");
              if (!said.has("wet")) say("Слишком мокро. Подождём, пока тучка отдохнёт");
              said.add("wet");
            } else if (e.t === "gust") a.play("gust");
            else if (e.t === "rain" && !e.tamed) a.play("rain");
            else if (e.t === "play") a.play("play");
            else if (e.t === "win") {
              a.play("win");
              setToast(null);
              setSave((v) => finish(v, s.level.id));
              setPhase("won");
              winT.current = window.setTimeout(() => setWinCard(true), WIN_CARD_MS);
            }
          }
          s.events.length = 0;
          if (keep) store();
          showHud();
        }
      }
      r.frame(ph === "paused" ? 0 : dt);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      im.destroy();
    };
  }, [inGarden, say, setPhase, setSave, showHud, store]);

  const [winCard, setWinCard] = useState(false);
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (phase !== "won") setWinCard(false);
    setSure(false);
  }, [phase, levelKey]);

  /* ---------- пауза, сворачивание, закрытие ---------- */
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== "Escape" && e.code !== "KeyP") return;
      if (phaseRef.current === "play") pause();
      else if (phaseRef.current === "paused") resume();
    };
    const hide = () => {
      if (document.hidden) {
        pause();
        audio.current?.sleep();
      } else if (phaseRef.current === "won" || phaseRef.current === "admire") audio.current?.unlock();
    };
    const leave = () => {
      if (game.current && phaseRef.current !== "map") store();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("blur", pause);
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      leave();
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", pause);
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [pause, resume, store]);

  // на телефоне сад — во весь экран, страница под ним не прокручивается
  useEffect(() => {
    document.documentElement.classList.toggle("semik-open", inGarden);
    // на компьютере — подкручиваем страницу, чтобы сад был виден целиком
    if (inGarden && !isPhone()) stage.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    return () => document.documentElement.classList.remove("semik-open");
  }, [inGarden]);

  const setting = (p: Partial<SemikSave["settings"]>) => {
    setSave((v) => ({ ...v, settings: { ...v.settings, ...p } }));
    const s = saveRef.current.settings;
    audio.current?.set(s.sound, s.volume);
    keys.current?.reset();
  };

  const openTab = (t: "garden" | "friends") => {
    if (t === "friends" && phase !== "map") toMap();
    setTab(t);
  };

  const level = getLevel(hud.level);
  const biome = getBiome(level.biome);
  const next = nextLevel(level.id);
  const { sound, volume, control } = save.settings;
  const friendsMet = CREATURES.filter((c) => save.friends[c.id]).length;
  const current = getLevel(save.current);
  const canContinue = !!save.gardens[current.id] && !save.gardens[current.id].won;
  const upNext = LEVELS.find((l) => save.open.includes(l.id) && !save.done.includes(l.id));
  const main = canContinue ? current : upNext;

  return (
    <div className="game semik">
      <div className="game-top">
        <nav className="game-tabs" aria-label="Разделы игры">
          <button className={tab === "garden" ? "on" : undefined} onClick={() => openTab("garden")}>Сады</button>
          <button className={tab === "friends" ? "on" : undefined} onClick={() => openTab("friends")}>Друзья</button>
        </nav>
        <span className="game-wallet semik-count" title="Друзья: сколько видов приручено">
          <Heart /> {friendsMet} из {CREATURES.length}
        </span>
      </div>

      {tab === "garden" && phase === "map" && (
        <section className="semik-map" aria-label="Локации Аморантикума">
          {main && ready && (
            <div className="semik-main" style={{ background: getBiome(main.biome).garden[1] }}>
              <span className="semik-hero"><Pic id="semik/idle-down" size={132} /></span>
              <span className="semik-main-text">
                <b>{getBiome(main.biome).name}, сад {levelNo(main)}</b>
                <span>{canContinue ? `Озеленено ${save.best[main.id] || 0}% — Семик ждёт на том же месте` : getBiome(main.biome).text}</span>
              </span>
              <button className="game-btn primary semik-go" onClick={() => enter(main.id)}>{canContinue ? "Продолжить" : "Играть"}</button>
            </div>
          )}
          <ul className="semik-biomes">
            {BIOMES.map((b) => {
              const levels = LEVELS.filter((l) => l.biome === b.id);
              const open = ready && levels.some((l) => save.open.includes(l.id));
              const plants = Object.keys(b.tall).slice(0, 4);
              return (
                <li key={b.id} className={open ? undefined : "locked"}>
                  <span className="semik-pic" style={open ? { background: `linear-gradient(${b.garden[1]}, ${b.garden[0]})` } : undefined} aria-hidden="true">
                    {ready && plants.map((p, i) => <Pic key={p} id={`plant/${p}`} size={i % 2 ? 78 : 92} dark={!open} />)}
                  </span>
                  <div className="semik-biome-text">
                    <b>{b.name}</b>
                    <p>{open ? b.text : "Откроется, когда расцветут сады раньше по пути"}</p>
                    <span className="semik-levels">
                      {levels.map((l) => {
                        const can = save.open.includes(l.id);
                        const done = save.done.includes(l.id);
                        return (
                          <button
                            key={l.id}
                            disabled={!can}
                            className={done ? "done" : save.best[l.id] ? "part" : undefined}
                            onClick={() => (save.gardens[l.id]?.won ? setReplay(replay === l.id ? null : l.id) : enter(l.id))}
                            aria-label={`${b.name}, сад ${levelNo(l)}${done ? ", пройден" : can ? "" : ", закрыт"}`}
                          >
                            {can ? levelNo(l) : <Lock />}
                            {can && !!save.best[l.id] && <small>{save.best[l.id]}%</small>}
                          </button>
                        );
                      })}
                    </span>
                    {levels.some((l) => l.id === replay) && (
                      <span className="semik-replay">
                        <button className="game-btn" onClick={() => enter(replay!)}>Погулять</button>
                        <button className="game-btn" onClick={() => enter(replay!, true)}>Вырастить заново</button>
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {inGarden && (
        <div className="semik-stage" ref={stage}>
          <div className="semik-hud">
            <span className="semik-place">{biome.name}<i>, {levelNo(level)}</i></span>
            <span className="semik-bar" role="progressbar" aria-valuenow={hud.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Озеленено">
              <i style={{ width: `${hud.pct}%` }} />
              <em style={{ left: `${level.goal * 100}%` }} />
              <b>{hud.pct}%</b>
            </span>
            <span className="semik-friends" title="Приручено"><Heart /> {hud.tamed}/{hud.all}</span>
            <button className="semik-ico" onClick={() => setting({ sound: !sound })} aria-label={sound ? "Выключить звук" : "Включить звук"} aria-pressed={!sound}><SoundIcon on={sound} /></button>
            {phase === "admire" || phase === "won" ? (
              <button className="semik-ico wide" onClick={toMap}>К садам</button>
            ) : (
              <button className="semik-ico" onClick={phase === "paused" ? resume : pause} aria-label="Пауза"><PauseIcon /></button>
            )}
          </div>
          <div className="semik-field">
            <canvas ref={canvas} aria-label={`${biome.name}: поле игры`} />
            {stick && (
              <span className="semik-stick" style={{ left: stick.x, top: stick.y }} aria-hidden="true">
                <i style={{ transform: `translate(${stick.dx}px, ${stick.dy}px)` }} />
              </span>
            )}
            {toast && phase !== "paused" && <p className="semik-toast" role="status">{toast}</p>}

            {phase === "paused" && (
              <div className="semik-overlay">
                <div className="semik-card">
                  <h2>Пауза</h2>
                  <button className="game-btn primary" onClick={resume} autoFocus>Продолжить</button>
                  <label className="semik-volume">
                    Громкость
                    <input type="range" min={0} max={100} value={sound ? Math.round(volume * 100) : 0} onChange={(e) => setting({ volume: +e.target.value / 100, sound: +e.target.value > 0 })} />
                  </label>
                  <div className="semik-control" role="group" aria-label="Управление пальцем">
                    <span>Управление пальцем</span>
                    <span className="game-tabs">
                      <button className={control === "stick" ? "on" : undefined} onClick={() => setting({ control: "stick" })}>Джойстик</button>
                      <button className={control === "swipe" ? "on" : undefined} onClick={() => setting({ control: "swipe" })}>Свайпы</button>
                    </span>
                  </div>
                  <span className="semik-row">
                    <button className="game-btn" onClick={toMap}>К садам</button>
                    {sure ? (
                      <button className="game-btn semik-sure" onClick={() => enter(level.id, true)}>Точно? Сад исчезнет</button>
                    ) : (
                      <button className="game-btn" onClick={() => setSure(true)}>Начать заново</button>
                    )}
                  </span>
                </div>
              </div>
            )}

            {phase === "won" && winCard && (
              <div className="semik-win">
                <b>Сад расцвёл!</b>
                {newFriends.length > 0 && (
                  <span className="semik-new">
                    {newFriends.map((id) => <Pic key={id} id={`creature/${id}/friend`} size={52} />)}
                    <span>{newFriends.length > 1 ? "Новые друзья" : `Новый друг: ${getCreature(newFriends[0]).name}`}</span>
                  </span>
                )}
                <span className="semik-row">
                  <button className="game-btn" onClick={() => setPhase("admire")}>Полюбоваться</button>
                  {next ? <button className="game-btn primary" onClick={() => enter(next.id)}>Дальше</button> : <button className="game-btn primary" onClick={toMap}>К садам</button>}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
      {inGarden && <p className="game-help semik-help">Стрелки или WASD, мышь: держите кнопку, и Семик пойдёт к курсору. Пауза: Esc.</p>}

      {tab === "friends" && (
        <section className="collection">
          <ul className="collection-grid">
            {CREATURES.map((c) => {
              const n = save.friends[c.id];
              const met = n !== undefined;
              return (
                <li key={c.id} className={`coll-card${n ? "" : " unknown"}`}>
                  <Pic id={`creature/${c.id}/${n ? "friend" : "walk"}`} size={104} dark={!n} />
                  <b>{met ? c.name : "Кто-то ещё"}</b>
                  <span className="coll-count">{n ? c.text : met ? "Встречали, но пока не подружились" : "Живёт где-то дальше"}</span>
                  {!!n && <span className="semik-times"><Heart /> {n}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

const Heart = () => (
  <svg className="semik-heart" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 20.5C2 14 3.5 5 8.5 5c2 0 3 1.2 3.5 2.3C12.5 6.2 13.5 5 15.5 5c5 0 6.5 9-3.5 15.5z" />
  </svg>
);
const Lock = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="2.4" />
    <rect x="5.5" y="11" width="13" height="9" rx="2.5" fill="currentColor" />
  </svg>
);
