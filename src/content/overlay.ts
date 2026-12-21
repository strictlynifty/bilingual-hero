import { formatSeasonEpisode } from "../detect/episode-label.ts";
import { friendlyHostMessage } from "../hosts/host-message.ts";
import { trackMatchesRead } from "../hosts/languages.ts";
import { normalizeMarkup } from "../parser/markup.ts";
import { effectiveLift, liftAfterDrag, nudgeAfterReflow, placeOverlay, type Box } from "./placement.ts";
import { isNetflixPage, overlayBox, overlayMountFrame, rectOf } from "./player-frame.ts";
import { tokenizeSubtitle, type TextRun } from "../render/sanitize.ts";
import type { OverlayPayload } from "../shared/messages.ts";
import { fontFamilyName, subtitleFontStack } from "../shared/fonts.ts";
import type { Cue, StyleSettings, SyncState } from "../shared/types.ts";
import { EMPTY_SYNC } from "../shared/types.ts";
import { activeCues, nearbyCues, nudgeSync, subtitleClock, syncFromFirstTap, syncFromSecondTap, videoTimeForClock, driftActive } from "../timing/sync.ts";
import { formatOffset, parseOffset, snapToNotch } from "../timing/offset.ts";
import { browserApi } from "../platform/browser.ts";

const HOST_ID = "bilingual-hero-overlay";

export class Overlay {
  private host = document.createElement("div");
  private shadow: ShadowRoot;
  private box: HTMLElement;
  private lines: HTMLElement;
  private notice: HTMLElement;
  private panel: HTMLElement;
  private mark: HTMLButtonElement;
  private video: HTMLVideoElement | null = null;
  private payload: OverlayPayload = { action: "idle" };
  private cues: Cue[] = [];
  private sync: SyncState = EMPTY_SYNC;
  private nativeTrack: TextTrack | null = null;
  private onTime = () => this.paint();
  private onLayout = () => this.place();
  private clockTimer = 0;
  private lastClock = Number.NaN;

  constructor() {
    this.host.id = HOST_ID;
    this.host.style.cssText = "all: initial; display: block; position: fixed; z-index: 2147483647; pointer-events: none; overflow: visible;";
    this.stackHost();
    this.shadow = this.host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = CSS;
    this.shadow.append(style);
    this.box = el("div", "box");
    this.lines = el("div", "lines");
    this.notice = el("div", "notice");
    this.panel = el("div", "panel");
    this.mark = document.createElement("button");
    this.mark.className = "mark";
    this.mark.type = "button";
      this.mark.title = "Bilingual Hero";
      this.mark.setAttribute("aria-label", "Bilingual Hero");
      const logo = document.createElement("img");
      logo.src = browserApi().runtime.getURL("icons/brandmark.svg");
      logo.alt = "";
      logo.draggable = false;
      this.mark.append(logo);
      this.mark.addEventListener("click", () => {
        if (this.payload.action === "need-languages" || this.payload.action === "confirm") {
          this.panel.hidden = false;
          this.renderPanel();
        } else {
          this.panel.hidden = !this.panel.hidden;
          if (!this.panel.hidden) this.renderResults();
        }
        if (this.panel.hidden) this.mark.blur();
        this.syncMark();
      });
      document.addEventListener("mousemove", (event) => this.onPointer(event), true);
      document.documentElement.addEventListener("mouseleave", () => this.onPointerLeave());
      document.addEventListener("mouseout", (event) => {
        if (event.relatedTarget === null) this.onPointerLeave();
      });
      window.addEventListener("blur", () => this.onPointerLeave());
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        this.shadow.querySelectorAll(".menu").forEach((node) => node.remove());
        this.lines.querySelectorAll(".line").forEach((node) => node.removeAttribute("aria-expanded"));
      });
    this.box.append(this.lines, this.notice, this.panel, this.mark);
    this.shadow.append(this.box);
    document.documentElement.append(this.host);
    window.addEventListener("scroll", this.onLayout, true);
    window.addEventListener("resize", this.onLayout);
    document.addEventListener("fullscreenchange", () => {
      this.raiseHost = true;
      this.place();
      this.syncNative();
      const raf = window.requestAnimationFrame?.bind(window);
      if (raf) raf(() => this.place());
    });
  }

  setVideo(video: HTMLVideoElement | null): void {
    const same = this.video === video;
    const detached = !this.host.isConnected;
    if (same && !detached) return;
    if (!same) {
      this.unbindVideo(this.video);
      this.video = video;
      this.bindVideo(video);
      this.resizeObserver?.disconnect();
      this.resizeObserver = null;
      if (video && typeof ResizeObserver !== "undefined") {
        this.resizeObserver = new ResizeObserver(() => this.place());
        this.resizeObserver.observe(video);
        const frame = overlayMountFrame(video);
        if (frame && frame !== video) this.resizeObserver.observe(frame);
      }
    }
    this.raiseHost = true;
    this.place();
    this.paint();
    this.syncClock();
  }

  /** Read-only listeners. Playback position, rate, and source stay with the site player. */
  private bindVideo(video: HTMLVideoElement | null): void {
    if (!video) return;
    video.addEventListener("timeupdate", this.onTime);
    video.addEventListener("seeked", this.onTime);
    video.addEventListener("seeking", this.onTime);
    video.addEventListener("play", this.onTime);
    video.addEventListener("pause", this.onTime);
    video.addEventListener("loadedmetadata", this.onLayout);
  }

  private unbindVideo(video: HTMLVideoElement | null): void {
    if (!video) return;
    video.removeEventListener("timeupdate", this.onTime);
    video.removeEventListener("seeked", this.onTime);
    video.removeEventListener("seeking", this.onTime);
    video.removeEventListener("play", this.onTime);
    video.removeEventListener("pause", this.onTime);
    video.removeEventListener("loadedmetadata", this.onLayout);
  }

  private syncClock(): void {
    const render = this.payload.action === "render" || this.payload.action === "site-overlay";
    if (!this.video || !render) {
      this.stopClock();
      return;
    }
    if (this.clockTimer) return;
    const handle = window.setInterval(() => {
      const time = this.video?.currentTime ?? 0;
      if (time === this.lastClock) return;
      this.lastClock = time;
      this.paint();
    }, 200);
    this.clockTimer = handle as unknown as number;
    const maybeTimer = handle as unknown as { unref?: () => void };
    maybeTimer.unref?.();
  }

  private stopClock(): void {
    if (!this.clockTimer) return;
    window.clearInterval(this.clockTimer);
    this.clockTimer = 0;
  }

  apply(payload: OverlayPayload): void {
    this.payload = payload;
    this.sync = payload.sync ?? this.sync;
    if (payload.action === "idle") {
      this.host.hidden = true;
      this.panel.hidden = true;
      this.notice.hidden = true;
      this.shadow.querySelectorAll(".menu").forEach((node) => node.remove());
      this.mark.classList.remove("visible");
      this.mark.setAttribute("aria-expanded", "false");
      this.stopClock();
      return;
    }
    if (payload.action === "site-overlay" && this.video) {
      this.bindSiteCues(this.video, payload.read || "");
    } else if (payload.cues) {
      this.cues = payload.cues;
    } else if (payload.action !== "render") {
      this.cues = [];
    }
    this.renderPanel();
    this.place();
    this.presentNotice(payload);
    this.paint();
    this.syncNative();
    this.syncMark();
    this.syncClock();
  }

  private presentNotice(payload: OverlayPayload): void {
    if (payload.error) {
      this.notice.hidden = false;
      this.notice.textContent = friendlyHostMessage(payload.error);
      window.clearTimeout(this.noticeTimer);
      this.noticeTimer = window.setTimeout(() => {
        this.notice.hidden = true;
        this.notice.textContent = "";
      }, 6000);
      return;
    }
    const flash = payload.flash;
    const fresh = Boolean(flash && Date.now() - flash.at < 5000 && this.shownFlash !== flash.id);
    if (flash && fresh) {
      this.shownFlash = flash.id;
      this.notice.hidden = false;
      this.notice.textContent = flash.text;
      window.clearTimeout(this.noticeTimer);
      this.noticeTimer = window.setTimeout(() => {
        this.notice.hidden = true;
        this.notice.textContent = "";
      }, 2200);
      return;
    }
    const standing = payload.action === "confirm" || payload.action === "need-languages";
    this.notice.hidden = !standing || !payload.notice;
    this.notice.textContent = standing ? (payload.notice || "") : "";
  }

  nudge(delta: number): void {
    this.sync = nudgeSync(this.sync, delta);
    this.paint();
    this.syncNative();
    this.reportSync();
  }

  private paint(): void {
    const style = this.payload.style;
    if (style) applyStyle(this.box, style);
    this.applyLift();
    this.lines.replaceChildren();
    for (const node of this.box.querySelectorAll(":scope > .line")) node.remove();
    const time = this.video?.currentTime ?? 0;
    const hideSigns = this.payload.hideSigns !== false;
    if (this.payload.action === "render" || this.payload.action === "site-overlay") {
      const active = activeCues(this.cues, time, this.sync, hideSigns);
      for (const cue of active.slice(0, 3)) {
        const line = document.createElement("button");
        line.className = `line ${cue.position}`;
        line.type = "button";
        renderRuns(line, tokenizeSubtitle(cue.text));
        line.addEventListener("click", (event) => {
          if (event.detail > 1) {
            this.resetPosition();
            return;
          }
          if (this.suppressClick) {
            this.suppressClick = false;
            return;
          }
          this.toggleMenu(line, cue);
        });
        line.addEventListener("pointerdown", (event) => this.beginDrag(event, line));
        line.addEventListener("pointermove", (event) => this.moveDrag(event));
        line.addEventListener("pointerup", () => this.endDrag());
        line.addEventListener("pointercancel", () => this.endDrag());
        (cue.position === "top" ? this.box : this.lines).append(line);
      }
    }
  }

  /**
   * Windowed playback keeps the host on documentElement, last, so a swapped
   * video cannot cover it. Netflix mounts into the positioned watch view so
   * the line sits with the picture even when the video box is a strip.
   * A fullscreen container (not the video element) becomes the host parent.
   * Fullscreen on the video itself stays on documentElement; DOM lines still
   * paint, and a native text track is added only when that video can show it.
   */
  private mountHost(): void {
    this.stackHost();
    const fullscreen = document.fullscreenElement;
    const video = this.video;
    if (fullscreen && video && fullscreen === video) {
      this.attach(document.documentElement, true);
      this.raiseHost = false;
      return;
    }
    if (fullscreen instanceof HTMLElement && fullscreen !== document.documentElement) {
      this.attach(fullscreen, true);
      return;
    }
    const frame = video ? overlayMountFrame(video) : null;
    if (frame) {
      this.attach(frame, true);
      return;
    }
    this.attach(document.documentElement, true);
    this.raiseHost = false;
  }

  private attach(parent: HTMLElement, raise: boolean): void {
    if (!this.host.isConnected || this.host.parentElement !== parent || (raise && parent.lastElementChild !== this.host)) {
      parent.append(this.host);
    }
  }

  private stackHost(position: "fixed" | "absolute" = "fixed"): void {
    this.host.style.setProperty("display", "block", "important");
    this.host.style.setProperty("position", position, "important");
    this.host.style.setProperty("z-index", "2147483647", "important");
    this.host.style.setProperty("pointer-events", "none", "important");
    this.host.style.setProperty("overflow", "visible", "important");
    this.host.style.setProperty("visibility", "visible", "important");
  }

  private place(): void {
    const video = this.video;
    this.mountHost();
    if (!video || this.payload.action === "idle") {
      this.host.hidden = true;
      this.mark.classList.remove("visible");
      return;
    }
    this.host.hidden = false;
    const parent = this.host.parentElement;
    const fullscreen = document.fullscreenElement;
    const videoRect = overlayBox(video);
    const mountedInPlayer = Boolean(parent && parent !== document.documentElement && video && parent.contains(video));
    const parentIsFullscreen = Boolean(parent && fullscreen && parent === fullscreen);
    const parentRect = (parentIsFullscreen || mountedInPlayer) && parent instanceof HTMLElement ? rectOf(parent) : undefined;
    if (mountedInPlayer && !parentIsFullscreen) {
      this.stackHost("absolute");
      this.host.style.top = "0px";
      this.host.style.left = "0px";
      this.host.style.width = "100%";
      this.host.style.height = "100%";
      this.noteFrame(parentRect && parentRect.height >= 80 ? parentRect.height : videoRect.height);
      return;
    }
    const placed = placeOverlay({ video: videoRect, parentIsFullscreen, parent: parentRect });
    if (placed.mode === "fixed-viewport") {
      this.stackHost("fixed");
      this.host.style.top = `${placed.top}px`;
      this.host.style.left = `${placed.left}px`;
      this.host.style.width = `${placed.width}px`;
      this.host.style.height = `${placed.height}px`;
      this.noteFrame(placed.height);
      return;
    }
    this.stackHost("absolute");
    if (placed.mode === "absolute-fill") {
      this.host.style.top = "0px";
      this.host.style.left = "0px";
      this.host.style.width = "100%";
      this.host.style.height = "100%";
      this.noteFrame(parentRect && parentRect.height >= 80 ? parentRect.height : Math.max(videoRect.height, parentRect?.height ?? 0));
      return;
    }
    this.host.style.top = `${placed.top}%`;
    this.host.style.left = `${placed.left}%`;
    this.host.style.width = `${placed.width}%`;
    this.host.style.height = `${placed.height}%`;
    this.noteFrame(videoRect.height);
  }

  openLineList(): void {
    if (!this.cues.length || this.payload.action === "idle") return;
    this.showLines();
    this.syncMark();
  }

  private onPointer(event: MouseEvent): void {
    if (!this.video || this.payload.action === "idle") return;
    const rect = this.video.getBoundingClientRect();
    const over = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!over) {
      this.onPointerLeave();
      return;
    }
    this.pointerOver = true;
    this.recentlyMoved = true;
    window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      this.recentlyMoved = false;
      this.syncMark();
    }, 2500);
    if (!this.controlTimer) this.controlTimer = window.setInterval(() => this.syncMark(), 500);
    this.syncMark();
  }

  private onPointerLeave(): void {
    this.pointerOver = false;
    this.recentlyMoved = false;
    window.clearTimeout(this.idleTimer);
    window.clearInterval(this.controlTimer);
    this.controlTimer = 0;
    if (this.panel.hidden) {
      this.shadow.querySelectorAll(".menu").forEach((node) => node.remove());
      this.lines.querySelectorAll(".line").forEach((node) => node.removeAttribute("aria-expanded"));
    }
    this.syncMark();
  }

  private syncMark(): void {
    const panelOpen = !this.panel.hidden;
    const focused = this.mark.matches(":focus-visible");
    const controls = this.detectControls();
    let visible = panelOpen || focused;
    if (!visible && this.payload.action !== "idle" && this.pointerOver && this.recentlyMoved) {
      visible = controls !== false;
    }
    this.placeMark();
    this.mark.classList.toggle("visible", visible);
    this.mark.setAttribute("aria-expanded", panelOpen ? "true" : "false");
  }

  /** True when the site's control bar is showing, false when it is hidden, null when it cannot be found. */
  private detectControls(): boolean | null {
    const video = this.video;
    if (!video) return null;
    const root = video.parentElement;
    if (!root) return null;
    const videoRect = video.getBoundingClientRect();
    let found = false;
    let shown = false;
    const nodes = root.querySelectorAll("[class*='control' i], [class*='toolbar' i]");
    for (const node of nodes) {
      if (!(node instanceof HTMLElement) || node.id === HOST_ID || this.host.contains(node)) continue;
      const rect = node.getBoundingClientRect();
      if (rect.width < 80 || rect.height < 12 || rect.height > videoRect.height * 0.45) continue;
      if (rect.top < videoRect.top + videoRect.height * 0.55) continue;
      if (rect.bottom < videoRect.top || rect.top > videoRect.bottom + 8) continue;
      found = true;
      const style = getComputedStyle(node);
      const hidden = style.display === "none" || style.visibility === "hidden" || Number(style.opacity) < 0.15;
      if (!hidden) shown = true;
    }
    return found ? shown : null;
  }

  /**
   * Stay in the top right until a control is found there, then stay lower.
   * Hidden controls still count, so the button does not jump when they fade.
   */
  private placeMark(): void {
    const video = this.video;
    if (!video) return;
    const blocked = occupiesPlayerCorner(video, this.host);
    this.mark.classList.toggle("clear", blocked);
    this.panel.classList.toggle("clear", blocked);
  }

  private toggleMenu(line: HTMLButtonElement, cue: Cue): void {
    this.shadow.querySelectorAll(".menu").forEach((node) => node.remove());
    this.lines.querySelectorAll(".line").forEach((node) => node.removeAttribute("aria-expanded"));
    const menu = el("div", "menu");
    const readout = el("span", "readout");
    const sign = this.sync.offset > 0 ? "+" : this.sync.offset < 0 ? "−" : "";
    readout.textContent = `${sign}${Math.abs(this.sync.offset).toFixed(2)} s`;
    const divider = el("span", "divider");
    menu.append(
      readout,
      actionButton("−0.5", () => this.nudge(-0.5)),
      actionButton("−0.1", () => this.nudge(-0.1)),
      actionButton("+0.1", () => this.nudge(0.1)),
      actionButton("+0.5", () => this.nudge(0.5)),
      divider,
      actionButton("Tap line", () => this.tap(cue)),
      actionButton("Reset position", () => this.resetPosition()),
      actionButton("Line list", () => this.showLines()),
    );
    line.setAttribute("aria-expanded", "true");
    if (line.classList.contains("top")) line.after(menu);
    else this.lines.prepend(menu);
  }

  private tap(cue: Cue): void {
    const videoTime = this.video?.currentTime ?? 0;
    this.sync = this.sync.tap1 && !this.sync.tap2
      ? syncFromSecondTap(this.sync, videoTime, cue.start)
      : syncFromFirstTap(videoTime, cue.start);
    this.reportSync();
    this.paint();
    this.syncNative();
    this.renderPanel();
  }

  private showLines(): void {
    this.panel.hidden = false;
    const time = this.video?.currentTime ?? 0;
    const body = el("div", "panel-body scroll");
    const cues = nearbyCues(this.cues, time, this.sync, this.payload.hideSigns !== false, 40);
    const clock = subtitleClock(time, this.sync);
    for (const cue of cues.slice(0, 24)) {
      const button = document.createElement("button");
      button.type = "button";
      const current = clock >= cue.start && clock < cue.end;
      const before = cue.end <= clock;
      button.className = `cue${current ? " current" : ""}${before ? " dim" : ""}`;
      const when = document.createElement("small");
      when.textContent = current ? `${formatCueClock(cue.start)} · on screen now` : formatCueClock(cue.start);
      const text = document.createElement("span");
      text.textContent = cue.text.replace(/<[^>]+>/g, "");
      button.append(when, text);
      button.addEventListener("click", () => this.tap(cue));
      body.append(button);
    }
    const sign = this.sync.offset > 0 ? "+" : this.sync.offset < 0 ? "−" : "";
    const shell = this.panelFrame(
      "Tap the line you hear",
      `${sign}${Math.abs(this.sync.offset).toFixed(2)} s`,
      body,
      driftActive(this.sync) ? "Drift correction is on" : "Two taps turn on drift correction",
    );
    this.panel.replaceChildren(shell);
    this.syncMark();
  }

  private renderResults(): void {
    const payload = this.payload;
    const body = el("div", "panel-body scroll");
    if (payload.error) body.append(noticeBlock(friendlyHostMessage(payload.error)));
    if (payload.quotaWarning) body.append(noticeBlock(friendlyHostMessage(payload.quotaWarning)));
    const rows = payload.results ?? [];
    if (rows.length === 0) {
      const empty = el("p", "kicker");
      empty.textContent = "No other subtitles for this episode yet.";
      body.append(empty);
    }
    const undo = document.createElement("button");
    undo.type = "button";
    undo.className = "secondary";
    undo.textContent = "Undo";
    undo.addEventListener("click", () => {
      browserApi().runtime.sendMessage({ type: "undo" }).then((next: OverlayPayload) => this.apply(next));
    });
    body.append(undo);
    for (const result of rows) body.append(resultRow(result, result.key === payload.activeKey, (key) => {
      void this.pickResult(key);
    }));
    const count = rows.length ? `${rows.length} found` : "";
    const shell = this.panelFrame(payload.action === "error" ? "Subtitles" : "Other results", count, body, "Subtitles provided by OpenSubtitles.com");
    this.panel.replaceChildren(shell);
  }

  private renderPanel(): void {
    const payload = this.payload;
    if (payload.action === "confirm" || payload.action === "need-languages") {
      this.panel.hidden = false;
      const body = el("div", "panel-body");
      if (payload.action === "need-languages") {
        const intro = el("p", "kicker");
        intro.textContent = "Choosing a language loads subtitles for this video.";
        body.append(intro, languagePicker());
      } else body.append(confirmForm(payload, (formBody) => {
          browserApi().runtime.sendMessage({ type: "confirm", body: formBody }).then((next: OverlayPayload) => this.apply(next));
        }));
      const title = payload.action === "need-languages" ? "Set up this watch session" : "Is this the right title?";
      const foot = payload.action === "need-languages" ? "Change later in the toolbar popup" : "";
      this.panel.replaceChildren(this.panelFrame(title, "", body, foot));
      this.syncMark();
      return;
    }
    if (payload.action === "error" || ((payload.results?.length ?? 0) > 0 && !this.panel.hidden)) {
      this.renderResults();
      if (payload.action === "error") this.panel.hidden = false;
    }
  }

  private panelFrame(title: string, aside: string, body: HTMLElement, foot: string): HTMLElement {
    const fill = el("div", "panel-fill");
    const head = el("div", "panel-head");
    const heading = document.createElement("h3");
    heading.textContent = title;
    head.append(heading);
    if (aside) {
      const count = el("span", "count");
      count.textContent = aside;
      head.append(count);
    }
    const close = document.createElement("button");
    close.type = "button";
    close.className = "icon";
    close.setAttribute("aria-label", "Close");
    close.textContent = "×";
    close.addEventListener("click", () => {
      this.panel.hidden = true;
      this.syncMark();
    });
    head.append(close);
    fill.append(head, body);
    if (foot) {
      const bar = el("div", "panel-foot");
      if (foot.includes("OpenSubtitles.com")) {
        bar.append("Subtitles provided by ");
        const link = document.createElement("a");
        link.href = "https://www.opensubtitles.com";
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = "OpenSubtitles.com";
        bar.append(link);
      } else {
        bar.textContent = foot;
      }
      fill.append(bar);
    }
    return fill;
  }

  private reportSync(): void {
    browserApi().runtime.sendMessage({ type: "set-sync", sync: this.sync }).catch(() => undefined);
  }

  private drag: { y: number; lift: number; moved: boolean } | null = null;
  private nudgeLift = 0;
  private placedHeight = 0;
  private suppressClick = false;
  private resizeObserver: ResizeObserver | null = null;

  private beginDrag(event: PointerEvent, line: HTMLElement): void {
    if (event.button !== 0) return;
    this.drag = { y: event.clientY, lift: effectiveLift(this.styleLift(), this.nudgeLift), moved: false };
    line.setPointerCapture?.(event.pointerId);
  }

  private moveDrag(event: PointerEvent): void {
    if (!this.drag) return;
    const height = this.placedHeight || this.host.getBoundingClientRect().height;
    if (Math.abs(event.clientY - this.drag.y) > 4) this.drag.moved = true;
    const next = liftAfterDrag(this.drag.lift, event.clientY - this.drag.y, height);
    this.nudgeLift = next - this.styleLift();
    this.applyLift();
  }

  private endDrag(): void {
    if (this.drag?.moved) this.suppressClick = true;
    this.drag = null;
  }

  private styleLift(): number {
    const value = this.payload.style?.verticalPosition;
    return typeof value === "number" && Number.isFinite(value) ? value : 14;
  }

  private applyLift(): void {
    this.box.style.setProperty("--bottom", `${effectiveLift(this.styleLift(), this.nudgeLift)}%`);
  }

  private noteFrame(height: number): void {
    this.nudgeLift = nudgeAfterReflow(this.placedHeight, height, this.nudgeLift);
    this.placedHeight = height;
    this.applyLift();
  }

  private resetPosition(): void {
    this.nudgeLift = 0;
    this.shadow.querySelectorAll(".menu").forEach((node) => node.remove());
    this.lines.querySelectorAll(".line").forEach((node) => node.removeAttribute("aria-expanded"));
    this.applyLift();
    browserApi().runtime.sendMessage({ type: "reset-lift" }).then((result: { verticalPosition?: number }) => {
      if (typeof result?.verticalPosition === "number" && this.payload.style) {
        this.payload = { ...this.payload, style: { ...this.payload.style, verticalPosition: result.verticalPosition } };
        this.applyLift();
      }
    }).catch(() => undefined);
  }

  private raiseHost = false;
  private sitePull: (() => void) | null = null;
  private shownFlash = "";
  private noticeTimer = 0;
  private pointerOver = false;
  private recentlyMoved = false;
  private idleTimer = 0;
  private controlTimer = 0;

  private async pickResult(key: string): Promise<void> {
    const browser = browserApi();
    let next = await browser.runtime.sendMessage({ type: "pick", key, confirmed: false }) as OverlayPayload;
    if (next?.needsConfirm) {
      const label = next.costLabel || "This uses an OpenSubtitles download.";
      if (!confirm(`${label} Continue?`)) return;
      next = await browser.runtime.sendMessage({ type: "pick", key, confirmed: true }) as OverlayPayload;
    }
    if (next?.action) this.apply(next);
  }

  private bindSiteCues(video: HTMLVideoElement, read: string): void {
    if (this.sitePull) {
      video.textTracks.removeEventListener("addtrack", this.sitePull);
    }
    const pull = () => {
      const cues = cuesFromSite(video, read);
      if (!cues.length) return;
      this.cues = cues;
      this.paint();
      this.syncNative();
    };
    this.sitePull = pull;
    video.textTracks.addEventListener("addtrack", pull);
    for (const track of video.textTracks) track.addEventListener("cuechange", pull);
    pull();
  }

  private syncNative(): void {
    const video = this.video;
    if (!video) return;
    if (document.fullscreenElement !== video || isNetflixPage(video.ownerDocument)) {
      if (this.nativeTrack) {
        clearTrack(this.nativeTrack);
        this.nativeTrack.mode = "disabled";
      }
      this.paint();
      return;
    }
    if (!this.nativeTrack) this.nativeTrack = video.addTextTrack("subtitles", "Bilingual Hero", "en");
    clearTrack(this.nativeTrack);
    const hideSigns = this.payload.hideSigns !== false;
    for (const cue of this.cues) {
      if (hideSigns && cue.sign) continue;
      const start = Math.max(0, videoTimeForClock(cue.start, this.sync));
      const end = Math.max(start + 0.2, videoTimeForClock(cue.end, this.sync));
      try {
        this.nativeTrack.addCue(new VTTCue(start, end, cue.text.replace(/<[^>]+>/g, "")));
      } catch { /* ignore a cue the browser refuses */ }
    }
    this.nativeTrack.mode = "showing";
    this.lines.replaceChildren();
  }
}

function cuesFromSite(video: HTMLVideoElement, read: string): Cue[] {
  const cues: Cue[] = [];
  for (const track of video.textTracks) {
    if (!trackMatchesRead(track.language || track.label, read)) continue;
    if (track.mode === "disabled") track.mode = "hidden";
    const list = track.cues;
    if (!list) continue;
    for (const cue of list) {
      const text = normalizeMarkup((cue as VTTCue).text || "");
      if (!text) continue;
      cues.push({ start: cue.startTime, end: cue.endTime, text, position: "bottom", sign: false, italic: text.includes("<i>") });
    }
  }
  return cues;
}

function languagePicker(): HTMLElement {
  const languages: Array<[string, string]> = [
    ["en", "English"], ["es", "Spanish"], ["es-419", "Spanish (Latin America)"], ["es-ES", "Spanish (Spain)"],
    ["nl", "Dutch"], ["ja", "Japanese"], ["pt-BR", "Portuguese (Brazil)"], ["fr", "French"], ["de", "German"],
    ["it", "Italian"], ["ko", "Korean"], ["zh", "Chinese"],
  ];
  const wrap = el("div", "stack");
  const make = (labelText: string) => {
    const label = document.createElement("label");
    label.textContent = labelText;
    const select = document.createElement("select");
    const blank = document.createElement("option");
    blank.value = "";
    blank.textContent = "Choose";
    select.append(blank);
    for (const [code, name] of languages) {
      const option = document.createElement("option");
      option.value = code;
      option.textContent = name;
      select.append(option);
    }
    label.append(select);
    wrap.append(label);
    return select;
  };
  const read = make("Subtitle language");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "primary";
  button.textContent = "Load subtitles";
  const note = el("p", "muted");
  button.addEventListener("click", () => {
    if (!read.value) {
      note.textContent = "Choose a subtitle language.";
      return;
    }
    browserApi().runtime.sendMessage({ type: "set-languages", read: read.value }).then((result: { ok?: boolean; error?: string }) => {
      if (!result?.ok) {
        note.textContent = result?.error || "Couldn't save the languages.";
        return;
      }
      window.dispatchEvent(new Event("bilingual-hero-rescan"));
    }).catch(() => {
      note.textContent = "Couldn't save the languages.";
    });
  });
  wrap.append(button, note);
  return wrap;
}

function confirmForm(payload: OverlayPayload, onOk: (body: Record<string, unknown>) => void): HTMLElement {
  const det = payload.detection;
  const form = el("form", "stack");
  const summaryText = formatSeasonEpisode(det?.season, det?.episode);
  if (summaryText) {
    const summary = el("p", "kicker");
    summary.textContent = summaryText;
    form.append(summary);
  }
  const name = field("Title", det?.title ?? "");
  const season = field("Season", det?.season != null ? String(det.season) : "");
  season.input.placeholder = det?.season != null ? "" : "Unknown";
  const episode = field("Episode", det?.episode != null ? String(det.episode) : "");
  const searchSeason = field("Search as season", det?.season != null ? String(det.season) : "");
  searchSeason.input.placeholder = "Same";
  const offset = field("Episode offset", "0");
  const pair = el("div", "pair");
  pair.append(season.label, episode.label);
  const more = el("div", "more");
  more.hidden = true;
  more.append(searchSeason.label, offset.label);
  const moreButton = document.createElement("button");
  moreButton.type = "button";
  moreButton.className = "secondary";
  moreButton.textContent = "More fields";
  moreButton.addEventListener("click", () => {
    more.hidden = !more.hidden;
  });
  const button = document.createElement("button");
  button.type = "submit";
  button.className = "primary";
  button.textContent = "Use this";
  const actions = el("div", "form-actions");
  actions.append(button, moreButton);
  form.append(name.label, pair, more, actions);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    onOk({
      title: name.input.value,
      season: numberOrUndefined(season.input.value),
      episode: numberOrUndefined(episode.input.value),
      kind: numberOrUndefined(episode.input.value) != null ? "episode" : (det?.kind ?? "movie"),
      searchSeason: numberOrUndefined(searchSeason.input.value),
      episodeOffset: numberOrUndefined(offset.input.value) ?? 0,
    });
  });
  if (payload.notice) {
    const note = el("p", "muted");
    note.textContent = payload.notice;
    form.append(note);
  }
  return form;
}

function field(labelText: string, value: string): { label: HTMLLabelElement; input: HTMLInputElement } {
  const label = document.createElement("label");
  label.textContent = labelText;
  const input = document.createElement("input");
  input.value = value;
  label.append(input);
  return { label, input };
}

function numberOrUndefined(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function resultRow(result: { key: string; source: string; release: string; fileName: string; hearingImpaired: boolean; aiTranslated: boolean; pageUrl?: string; saved?: boolean; costLabel?: string }, current: boolean, onPick: (key: string) => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = current ? "choice current" : "choice";
  const label = result.release || result.fileName;
  button.title = label;
  const name = document.createElement("span");
  name.className = "name";
  name.textContent = label;
  const meta = document.createElement("span");
  meta.className = "meta";
  const source = document.createElement("span");
  source.className = "src";
  source.textContent = result.source === "subdl" ? "SubDL" : "OpenSubtitles";
  meta.append(source);
  if (result.hearingImpaired) meta.append(document.createTextNode(" · HI"));
  if (result.aiTranslated) meta.append(document.createTextNode(" · machine or AI"));
  if (result.costLabel) meta.append(document.createTextNode(` · ${result.costLabel}`));
  button.append(name, meta);
  button.addEventListener("click", () => onPick(result.key));
  return button;
}

function noticeBlock(text: string): HTMLElement {
  const warn = el("p", "warn");
  warn.textContent = text;
  return warn;
}

function formatCueClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const remain = total % 60;
  return `${minutes}:${String(remain).padStart(2, "0")}`;
}

function actionButton(text: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  button.addEventListener("click", onClick);
  return button;
}

function applyStyle(box: HTMLElement, style: StyleSettings): void {
  box.style.setProperty("--fs", String(style.fontSize));
  box.style.setProperty("--color", style.color);
  box.style.setProperty("--stroke", `${style.outlineWidth}px`);
  box.style.setProperty("--stroke-color", style.outlineColor);
  box.style.setProperty("--font", subtitleFontStack(fontFamilyName(style.fontFamily)));
  box.style.setProperty("--bottom", `${style.verticalPosition}%`);
  box.style.setProperty("--bg", style.backgroundOn ? hexToRgba(style.backgroundColor, style.backgroundOpacity) : "transparent");
  box.style.setProperty("--shadow", style.shadow ? "0 2px 6px rgba(0,0,0,.85)" : "none");
}

function hexToRgba(hex: string, opacity: number): string {
  const match = hex.replace("#", "");
  if (match.length !== 6) return `rgba(20,22,26,${opacity})`;
  const r = parseInt(match.slice(0, 2), 16);
  const g = parseInt(match.slice(2, 4), 16);
  const b = parseInt(match.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${opacity})`;
}

function renderRuns(parent: HTMLElement, runs: TextRun[]): void {
  for (const run of runs) {
    if (run.type === "text") parent.append(document.createTextNode(run.text));
    else if (run.type === "break") parent.append(document.createElement("br"));
    else {
      const node = document.createElement(run.type === "italic" ? "i" : "b");
      renderRuns(node, run.children);
      parent.append(node);
    }
  }
}

function clearTrack(track: TextTrack): void {
  const cues = track.cues;
  if (!cues) return;
  for (const cue of [...cues]) track.removeCue(cue);
}

function el(tag: string, className: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

const CORNER_QUERY = "button, a, [role='button'], [data-uia], [class*='button' i], [class*='control' i], [class*='nfplayer' i]";

/** True when a player control sits in the same top-right slot as the on-video button. */
export function occupiesPlayerCorner(video: HTMLVideoElement, ignore: HTMLElement | null): boolean {
  const videoRect = video.getBoundingClientRect();
  if (videoRect.width < 1 || videoRect.height < 1) return false;
  const zone = {
    left: videoRect.right - 88,
    right: videoRect.right + 8,
    top: videoRect.top - 8,
    bottom: videoRect.top + 72,
  };
  const scope = playerScope(video);
  for (const node of queryDeep(scope, CORNER_QUERY)) {
    if (node.nodeType !== 1) continue;
    const el = node as HTMLElement;
    if (ignore && (el === ignore || ignore.contains(el))) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8 || rect.width > videoRect.width * 0.5) continue;
    const style = el.ownerDocument.defaultView?.getComputedStyle(el);
    if (style && (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0)) continue;
    const overlaps = rect.right > zone.left && rect.left < zone.right && rect.bottom > zone.top && rect.top < zone.bottom;
    if (overlaps) return true;
  }
  return false;
}

function playerScope(video: HTMLVideoElement): ParentNode {
  let node = video.parentElement;
  let scope: HTMLElement = node ?? video.ownerDocument.body;
  let hops = 0;
  while (node && hops < 6 && node !== video.ownerDocument.body && node !== video.ownerDocument.documentElement) {
    scope = node;
    node = node.parentElement;
    hops += 1;
  }
  return scope;
}

function queryDeep(root: ParentNode, selector: string): Element[] {
  const found: Element[] = [];
  const visit = (node: ParentNode) => {
    let matches: NodeListOf<Element>;
    try {
      matches = node.querySelectorAll(selector);
    } catch {
      return;
    }
    matches.forEach((el) => found.push(el));
    const all = node.querySelectorAll("*");
    if (found.length > 400) return;
    all.forEach((el) => {
      const shadow = (el as HTMLElement).shadowRoot;
      if (shadow) visit(shadow);
    });
  };
  visit(root);
  return found;
}

export function offsetLabel(sync: SyncState): string {
  return `${formatOffset(sync.offset)}${driftActive(sync) ? " · drift on" : ""}`;
}

export function parseTypedOffset(value: string): number | null {
  return parseOffset(value);
}

export function notch(value: number): number {
  return snapToNotch(value);
}

const CSS = `
:host { all: initial; display: block !important; position: fixed !important; z-index: 2147483647 !important; pointer-events: none; overflow: visible !important; visibility: visible !important; }
.box { position: absolute; inset: 0; pointer-events: none; container-type: size; font-family: var(--font, "Segoe UI", system-ui, sans-serif); color-scheme: dark; }
.lines { position: absolute; left: 6%; right: 6%; bottom: var(--bottom, 14%); display: flex; flex-direction: column; align-items: center; gap: 0.3em; pointer-events: none; }
.line { pointer-events: auto; cursor: grab; touch-action: none; border: 0; background: var(--bg, transparent); color: var(--color, #fafafa); font: inherit; font-family: var(--font, "Segoe UI", system-ui, sans-serif); font-weight: 600; font-size: calc(var(--fs, 5.4) * 1cqh); line-height: 1.25; text-align: center; max-width: 92%; padding: 0.08em 0.35em; border-radius: 6px; -webkit-text-stroke: var(--stroke, 2px) var(--stroke-color, #14161a); paint-order: stroke fill; text-shadow: var(--shadow, none); }
.line.top { position: absolute; top: 8%; bottom: auto; }
.line[aria-expanded="true"] { background: rgba(20, 22, 26, .35); box-shadow: inset 0 0 0 1px rgba(124, 198, 230, .6); }
.notice[hidden], .panel[hidden], .more[hidden] { display: none !important; }
.notice { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); max-width: 80%; pointer-events: none; background: rgba(20,22,26,.86); color: #fafafa; border: 1px solid rgba(255,255,255,.08); font-size: 12.5px; padding: 6px 12px; border-radius: 8px; }
.mark { position: absolute; top: 12px; right: 12px; width: 40px; height: 40px; display: grid; place-items: center; padding: 0; border: 1px solid rgba(255,255,255,.28); border-radius: 12px; background: transparent; box-shadow: 0 2px 8px rgba(0,0,0,.35); opacity: 0; pointer-events: none; transition: opacity 250ms ease, border-color 120ms ease; }
.mark img { width: 32px; height: 26px; display: block; object-fit: contain; pointer-events: none; }
.mark.clear { right: 76px; }
.mark.visible { opacity: 1; pointer-events: auto; transition-duration: 150ms; }
.mark:hover { border-color: rgba(255,255,255,.7); }
.mark:focus-visible { opacity: 1; pointer-events: auto; outline: 2px solid #7cc6e6; outline-offset: 2px; }
.mark[aria-expanded="true"] { border-color: rgba(242,180,107,.95); }
.mark[aria-expanded="true"]::after { content: ""; position: absolute; left: 8px; right: 8px; bottom: 3px; height: 2px; border-radius: 1px; background: #f2b46b; z-index: 1; }
.panel { position: absolute; right: 12px; top: 56px; width: min(340px, calc(100% - 24px)); max-height: calc(100% - 68px); display: flex; flex-direction: column; overflow: hidden; pointer-events: auto; background: #1e2127; color: #fafafa; border: 1px solid rgba(255,255,255,.08); border-radius: 12px; box-shadow: 0 16px 40px rgba(0,0,0,.5); font: 13px/1.4 "Segoe UI", system-ui, sans-serif; color-scheme: dark; }
.panel.clear { right: 76px; }
@supports not (backdrop-filter: blur(1px)) { .panel { background: #1e2127; } }
.panel-fill { display: flex; flex-direction: column; min-height: 0; max-height: inherit; }
.panel-head { display: flex; align-items: center; gap: 8px; padding: 12px 8px 8px 16px; }
.panel-head h3 { flex: 1; margin: 0; font-size: 14px; font-weight: 600; }
.panel-head .count { font-size: 12px; color: #b9bec9; font-variant-numeric: tabular-nums; }
.panel-head .icon { width: 28px; height: 28px; border: 0; border-radius: 6px; background: transparent; color: #b9bec9; font-size: 18px; line-height: 1; }
.panel-head .icon:hover { background: rgba(255,255,255,.08); color: #fafafa; }
.panel-body { padding: 0 8px 8px; overflow: auto; }
.panel-body.scroll { -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 28px), transparent); mask-image: linear-gradient(to bottom, #000 calc(100% - 28px), transparent); }
.panel-foot { padding: 8px 16px 10px; border-top: 1px solid rgba(255,255,255,.08); font-size: 11.5px; color: #b9bec9; }
.panel-foot a { color: #7cc6e6; text-decoration: none; }
.kicker { margin: 0 8px 12px; font-size: 13px; color: #b9bec9; overflow-wrap: anywhere; }
.choice, .cue { display: block; width: 100%; text-align: left; border: 0; background: transparent; border-radius: 8px; padding: 8px 10px 8px 12px; position: relative; color: #fafafa; font: inherit; cursor: pointer; }
.choice + .choice, .cue + .cue { margin-top: 2px; }
.choice .name { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; font-size: 13px; font-weight: 500; line-height: 1.35; }
.choice .meta, .cue small { display: flex; gap: 6px; align-items: center; margin-top: 2px; font-size: 11.5px; color: #b9bec9; }
.cue small { display: block; margin: 0 0 1px; font-variant-numeric: tabular-nums; }
.choice .src { font-weight: 600; color: #7cc6e6; }
.choice:hover, .cue:hover { background: rgba(255,255,255,.07); }
.choice:focus-visible, .cue:focus-visible, .menu button:focus-visible, .primary:focus-visible, .secondary:focus-visible { outline: 2px solid #7cc6e6; outline-offset: -2px; }
.choice.current, .cue.current { background: rgba(124,198,230,.14); }
.choice.current::before, .cue.current::before { content: ""; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: #7cc6e6; }
.choice.current .meta::after { content: "✓ In use"; margin-left: auto; font-weight: 600; color: #7cc6e6; font-size: 11px; }
.cue.dim { color: #b9bec9; }
.warn { margin: 0 8px 8px; background: rgba(242,180,107,.12); color: #f2b46b; border-radius: 8px; padding: 8px 10px; font-size: 12px; overflow-wrap: anywhere; }
label { display: flex; flex-direction: column; gap: 4px; margin: 0 8px 12px; font-size: 12px; font-weight: 500; color: #b9bec9; }
.pair { display: grid; grid-template-columns: 1fr 1fr; }
select, input { appearance: none; height: 36px; width: 100%; font: inherit; font-size: 13px; color: #fafafa; background: #1e2127; border: 1px solid #6b7280; border-radius: 8px; padding: 0 10px; }
select { padding-right: 30px; background: #1e2127 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1.5 1.5 6 6l4.5-4.5' fill='none' stroke='%23b9bec9' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 10px center; }
select:focus-visible, input:focus-visible { outline: none; border-color: #7cc6e6; box-shadow: 0 0 0 3px rgba(124,198,230,.28); }
select option { background: #1e2127; color: #fafafa; }
.form-actions { display: flex; gap: 8px; margin: 0 8px 4px; }
.primary, .secondary { height: 36px; border-radius: 8px; font: inherit; font-size: 13px; font-weight: 600; padding: 0 14px; cursor: pointer; }
.primary { flex: 1; border: 0; background: #7cc6e6; color: #14161a; }
.primary:hover { background: #97d3ec; }
.secondary { background: transparent; border: 1px solid #6b7280; color: #fafafa; }
.secondary:hover { background: rgba(255,255,255,.07); }
.muted { margin: 8px; color: #f2b46b; font-size: 12px; }
.menu { position: static; width: auto; display: flex; align-items: center; gap: 2px; padding: 4px; margin-bottom: 10px; pointer-events: auto; background: rgba(20,22,26,.94); -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); border: 1px solid rgba(255,255,255,.08); border-radius: 10px; box-shadow: 0 12px 32px rgba(0,0,0,.5); font: 13px/1 "Segoe UI", system-ui, sans-serif; color: #fafafa; }
.menu button { height: 32px; min-width: 44px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; color: #fafafa; font-weight: 600; font-variant-numeric: tabular-nums; cursor: pointer; }
.menu button:hover { background: rgba(255,255,255,.1); }
.menu .readout { padding: 0 8px 0 6px; font-size: 12px; font-weight: 500; color: #b9bec9; font-variant-numeric: tabular-nums; }
.menu .divider { width: 1px; height: 20px; margin: 0 4px; background: rgba(255,255,255,.14); }
.line.top + .menu { position: absolute; top: calc(8% + 2.2em); left: 50%; transform: translateX(-50%); }
`;
