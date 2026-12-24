/* ==========================================================================
   Azhar - portfolio site
   The page is almost entirely static CSS. This file handles the behaviour
   that cannot be expressed in CSS:
     1. the live clock (digital time/date + analogue hands)
     2. the hairline rules that draw themselves in on scroll
     3. the single "like" button in the footer
     4. current Hong Kong weather
   ========================================================================== */
(() => {
  "use strict";

  // Interim: keep the second Misc work in the source but hide it from the page.
  const secondMiscWork = document.querySelectorAll(".miscs > .misc")[1];
  if (secondMiscWork) secondMiscWork.hidden = true;

  /**
   * Lifecycle registry. Every timer and listener is registered here so it can
   * be suspended when the page is unloaded and resumed when the page is
   * restored from the back/forward cache. Without the resume step the clock
   * would freeze after a bfcache restore.
   */
  const registrations = [];

  const register = (add, remove) => {
    const entry = { add, remove, active: true };
    add();
    registrations.push(entry);
  };

  const suspend = () => {
    for (const entry of registrations) {
      if (entry.active) {
        entry.remove();
        entry.active = false;
      }
    }
  };

  const resume = () => {
    for (const entry of registrations) {
      if (!entry.active) {
        entry.add();
        entry.active = true;
      }
    }
  };

  /* ------------------------------------------------------------------
     1. Live clock
     Hong Kong currently observes UTC+8 year-round. Shift the instant by eight
     hours and use UTC methods for both faces, including the Intl fallback,
     independently of the visitor's timezone.
     ------------------------------------------------------------------ */
  const timeElement = document.getElementById("clock-time");
  const dateElement = document.getElementById("clock-date");
  const clockElement = document.querySelector(".clock");

  const makeFormatter = (options) => {
    if (typeof Intl === "undefined" || typeof Intl.DateTimeFormat !== "function") {
      return null;
    }
    try {
      return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
    } catch {
      return null;
    }
  };

  // "7:44 PM" - 12-hour clock with a leading-zero-free hour.
  const timeFormatter = makeFormatter({
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  // "Nov 17, 2026" - short month, day, full year.
  const dateFormatter = makeFormatter({
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  const MONTHS = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];

  /** Fallback time string when Intl is unavailable ("7:44 PM"). */
  const fallbackTime = (date) => {
    const hour = date.getUTCHours();
    const minute = String(date.getUTCMinutes()).padStart(2, "0");
    return `${hour % 12 || 12}:${minute} ${hour < 12 ? "AM" : "PM"}`;
  };

  /** Fallback date string when Intl is unavailable ("Nov 17, 2026"). */
  const fallbackDate = (date) =>
    `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;

  /** Rotates the hour, minute and second hands of the analogue clock. */
  const updateHands = (now) => {
    if (!clockElement) return;

    const hour = now.getUTCHours();
    const minute = now.getUTCMinutes();
    const second = now.getUTCSeconds();
    const angles = {
      "clock__hand--hour": ((hour % 12) + minute / 60) * 30,
      "clock__hand--minute": (minute + second / 60) * 6,
      "clock__hand--second": second * 6,
    };

    for (const [className, angle] of Object.entries(angles)) {
      const hand = clockElement.querySelector(`.${className}`);
      if (hand) hand.style.setProperty("--angle", `${angle}deg`);
    }
  };

  /** Writes the digital time/date and rotates the analogue hands. */
  const updateClock = () => {
    const now = new Date(Date.now() + 8 * 60 * 60 * 1000);
    if (timeElement) {
      timeElement.textContent = timeFormatter ? timeFormatter.format(now) : fallbackTime(now);
    }
    if (dateElement) {
      dateElement.textContent = dateFormatter ? dateFormatter.format(now) : fallbackDate(now);
    }
    updateHands(now);
  };

  if (timeElement || dateElement || clockElement) {
    let timer = null;
    register(
      () => {
        updateClock();
        timer = setInterval(updateClock, 1000);
      },
      () => {
        clearInterval(timer);
        timer = null;
      },
    );
  }

  /* Current Hong Kong weather, refreshed every 15 minutes. */
  const weatherElement = document.getElementById("weather");
  const temperatureElement = document.getElementById("weather-temperature");
  const conditionElement = document.getElementById("weather-condition");

  if (weatherElement && temperatureElement && conditionElement) {
    const conditions = {
      0: "Clear",
      1: "Mainly clear",
      2: "Partly cloudy",
      3: "Cloudy",
      45: "Fog",
      48: "Rime fog",
      51: "Light drizzle",
      53: "Drizzle",
      55: "Dense drizzle",
      56: "Light freezing drizzle",
      57: "Freezing drizzle",
      61: "Light rain",
      63: "Rain",
      65: "Heavy rain",
      66: "Light freezing rain",
      67: "Heavy freezing rain",
      71: "Light snow",
      73: "Snow",
      75: "Heavy snow",
      77: "Snow grains",
      80: "Light rain showers",
      81: "Rain showers",
      82: "Heavy rain showers",
      85: "Light snow showers",
      86: "Heavy snow showers",
      95: "Thunderstorm",
      96: "Thunderstorm with hail",
      99: "Thunderstorm with heavy hail",
    };
    const weatherUrl =
      "https://api.open-meteo.com/v1/forecast?latitude=22.3193&longitude=114.1694" +
      "&current=temperature_2m,weather_code,is_day&temperature_unit=celsius" +
      "&timezone=Asia%2FHong_Kong";
    let timer = null;
    let generation = 0;

    const updateWeather = async () => {
      const request = ++generation;
      try {
        const response = await fetch(weatherUrl);
        if (!response.ok) throw new Error(`Weather request failed (${response.status})`);
        const data = await response.json();
        const current = data?.current;
        const condition = conditions[current?.weather_code];
        if (
          typeof current?.temperature_2m !== "number" ||
          !Number.isFinite(current.temperature_2m) ||
          !Number.isInteger(current.weather_code) ||
          !Object.hasOwn(conditions, current.weather_code)
        ) {
          throw new Error("Invalid weather data");
        }
        if (request !== generation) return;
        const temperature = Math.round(current.temperature_2m);
        temperatureElement.textContent = `${temperature}°C`;
        conditionElement.textContent =
          current.weather_code === 0 && current.is_day === 1 ? "Sunny" : condition;
        weatherElement.hidden = false;
      } catch (error) {
        if (request !== generation) return;
        weatherElement.hidden = true;
        console.warn("Could not load Hong Kong weather:", error);
      }
    };

    register(
      () => {
        updateWeather();
        timer = setInterval(updateWeather, 15 * 60 * 1000);
      },
      () => {
        clearInterval(timer);
        timer = null;
        generation++;
      },
    );
  }

  /* ------------------------------------------------------------------
     2. Hairline rules
     Each .rule__line starts scaled to 0 and grows to its full width
     (see styles.css). The is-visible class is toggled rather than added
     once: while a rule is inside the reveal band it is drawn, and as soon
     as it leaves the band it resets to scaleX(0), so the line draws itself
     in again every time the visitor scrolls back to it. The checks also
     cover instant jumps (anchor links, restored scroll position) where an
     IntersectionObserver can miss the element entirely.
     ------------------------------------------------------------------ */
  const rules = Array.from(document.querySelectorAll(".rule"));

  if (rules.length) {
    let frame = 0;

    const revealRules = () => {
      frame = 0;
      const trigger = window.innerHeight * 0.8;

      for (const rule of rules) {
        const rect = rule.getBoundingClientRect();
        // Visible from the moment it passes 20% up from the bottom edge
        // until it has scrolled completely out through the top.
        rule.classList.toggle("is-visible", rect.top < trigger && rect.bottom > 0);
      }
    };

    // Batch scroll events into one layout read per animation frame.
    const scheduleReveal = () => {
      if (!frame) frame = requestAnimationFrame(revealRules);
    };

    revealRules();
    register(
      () => {
        window.addEventListener("scroll", scheduleReveal, { passive: true });
        window.addEventListener("resize", scheduleReveal);
      },
      () => {
        window.removeEventListener("scroll", scheduleReveal);
        window.removeEventListener("resize", scheduleReveal);
      },
    );
  }

  /* ------------------------------------------------------------------
     3. Footer like button
     With Supabase config the count is shared by every visitor: it is read
     on load and changed through a small RPC. localStorage still remembers
     whether THIS browser has liked, so a refresh cannot like twice.
     Without config the old per-browser count is used.
     ------------------------------------------------------------------ */
  const LIKE_KEY = "azhar-site-like";
  const likeButton = document.querySelector(".like-button");
  const config = window.AZHAR_SUPABASE || {};
  const endpoint = typeof config.url === "string" ? config.url.replace(/\/$/, "") : "";
  const hasConfig =
    /^https:\/\/[^/]+\.supabase\.co$/.test(endpoint) &&
    typeof config.anonKey === "string" &&
    config.anonKey.length > 20;

  if (likeButton) {
    const countElement = likeButton.querySelector(".like-count");
    const statusElement = document.querySelector(".like-status");
    const retryButton = document.querySelector(".like-retry");
    let state = { liked: false, count: 0 };
    let pending = null;
    let storageAvailable = true;

    try {
      const stored = JSON.parse(localStorage.getItem(LIKE_KEY) || "{}") || {};
      const storedCount = Number(stored.count);
      state = {
        liked: stored.liked === true,
        count: Number.isFinite(storedCount) ? Math.max(0, storedCount) : 0,
      };
      if (stored.pending) {
        if (
          typeof stored.pending.id !== "string" ||
          ![-1, 1].includes(stored.pending.delta) ||
          stored.pending.delta !== (state.liked ? -1 : 1)
        ) {
          throw new Error("Invalid pending like operation");
        }
        pending = stored.pending;
      }
    } catch {
      storageAvailable = false;
    }

    let busy = false;
    let ready = !hasConfig && !pending;
    let message =
      !hasConfig && pending
        ? "Your like may have been saved. Restore the shared configuration to check it."
        : "";
    let retry = false;

    const render = () => {
      likeButton.classList.toggle("is-liked", state.liked);
      likeButton.setAttribute("aria-pressed", String(state.liked));
      likeButton.setAttribute("aria-label", state.liked ? "Unlike this site" : "Like this site");
      likeButton.disabled = busy || !ready;
      if (countElement) countElement.textContent = String(state.count);
      if (statusElement) {
        statusElement.textContent = message;
        statusElement.hidden = !message;
      }
      if (retryButton) {
        retryButton.hidden = !retry;
        retryButton.disabled = busy;
      }
    };

    const persist = () => {
      try {
        localStorage.setItem(LIKE_KEY, JSON.stringify({ ...state, pending }));
        return true;
      } catch {
        return false;
      }
    };

    const headers = () => ({
      apikey: config.anonKey,
      Authorization: `Bearer ${config.anonKey}`,
      "Content-Type": "application/json",
    });

    const request = async (url, options) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const response = await fetch(url, { ...options, signal: controller.signal });
        if (!response.ok) throw new Error(`Likes request failed (${response.status})`);
        return await response.json();
      } finally {
        clearTimeout(timer);
      }
    };

    const readCount = async () => {
      const rows = await request(`${endpoint}/rest/v1/site_likes?id=eq.1&select=count`, {
        headers: headers(),
      });
      if (!Array.isArray(rows) || !Number.isInteger(rows[0]?.count) || rows[0].count < 0) {
        throw new Error("Invalid counter row");
      }
      return rows[0].count;
    };

    const adjustCount = async (operation) => {
      const result = await request(`${endpoint}/rest/v1/rpc/adjust_site_likes_once`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ p_operation_id: operation.id, p_delta: operation.delta }),
      });
      if (
        !["applied", "rejected"].includes(result?.status) ||
        !Number.isInteger(result.count) ||
        result.count < 0
      ) {
        throw new Error("Invalid like result");
      }
      return result;
    };

    const synchronize = async (refreshAfterWrite = true) => {
      if (busy) return;
      busy = true;
      ready = false;
      retry = false;
      message = "";
      render();
      try {
        if (!storageAvailable) throw new Error("Storage unavailable");
        if (pending) {
          const result = await adjustCount(pending);
          const previousState = state;
          if (result.status === "applied") {
            state = { liked: !state.liked, count: result.count };
          }
          const operation = pending;
          pending = null;
          if (!persist()) {
            state = previousState;
            pending = operation;
            throw new Error("Storage unavailable");
          }
          message = result.status === "rejected" ? "Like not saved. Please try again later." : "";
          if (result.status === "rejected") {
            ready = true;
            return;
          }
          if (!refreshAfterWrite) {
            ready = true;
            return;
          }
        }
        state.count = await readCount();
        if (!persist()) throw new Error("Storage unavailable");
        message = "";
        ready = true;
      } catch {
        if (!storageAvailable) {
          message = "Likes require valid browser storage. Restore it and reload.";
        } else {
          message = pending
            ? "Your like may have been saved. Retry to check before changing it."
            : "Likes are unavailable. Retry to reconnect.";
          retry = true;
        }
      } finally {
        busy = false;
        render();
      }
    };

    const onLike = async () => {
      if (busy || !ready) return;
      const delta = state.liked ? -1 : 1;
      if (!hasConfig) {
        state = { liked: !state.liked, count: Math.max(0, state.count + delta) };
        persist();
        render();
        return;
      }
      if (!globalThis.crypto?.randomUUID) {
        ready = false;
        message = "Likes require a secure browser connection.";
        render();
        return;
      }
      pending = { id: globalThis.crypto.randomUUID(), delta };
      if (!persist()) {
        pending = null;
        ready = false;
        message = "Likes require browser storage. Retry after enabling it.";
        retry = true;
        render();
        return;
      }
      await synchronize(false);
    };

    const retrySynchronization = () => synchronize();
    render();
    if (hasConfig) synchronize();

    register(
      () => {
        likeButton.addEventListener("click", onLike);
        retryButton?.addEventListener("click", retrySynchronization);
      },
      () => {
        likeButton.removeEventListener("click", onLike);
        retryButton?.removeEventListener("click", retrySynchronization);
      },
    );
  }

  window.addEventListener("pagehide", suspend);
  window.addEventListener("pageshow", resume);
})();
