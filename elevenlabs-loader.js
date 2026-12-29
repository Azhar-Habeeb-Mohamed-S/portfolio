/* Audience cohort, Amplitude analytics and the ElevenLabs widget. */
(() => {
  const AMPLITUDE_SCRIPTS = [
    "https://cdn.amplitude.com/libs/analytics-browser-2.55.3-min.js.gz",
    "https://cdn.amplitude.com/libs/plugin-session-replay-browser-1.40.1-min.js.gz",
  ];
  const DESKTOP_COHORT = "hk_desktop_1199_plus";
  const OTHER_COHORT = "mobile_or_non_hk";

  const footerLink = document.querySelector("#elevenlabs-footer-link");
  const emailLink = document.querySelector("#email-link");
  const eligibilityEndpoint =
    window.location.origin === "https://azhar-habeeb-mohamed-s.github.io"
      ? "https://portfolio-mu-five-g7pjgnktnh.vercel.app/api/elevenlabs-eligibility"
      : "/api/elevenlabs-eligibility";

  const loadScript = (src) =>
    new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.addEventListener("load", () => resolve(true), { once: true });
      script.addEventListener("error", () => resolve(false), { once: true });
      document.head.appendChild(script);
    });

  const windowWidth = window.innerWidth;

  // The endpoint reads Vercel's x-vercel-ip-country header and the Amplitude key.
  const visitor = fetch(eligibilityEndpoint, { headers: { Accept: "application/json" } })
    .then((response) => {
      if (!response.ok)
        throw new Error(`Visitor configuration request failed (${response.status})`);
      return response.json();
    })
    .catch((error) => {
      console.warn("Could not load visitor configuration:", error);
      return {};
    })
    .then((data) => ({
      cohort: data?.eligible === true && windowWidth >= 1199 ? DESKTOP_COHORT : OTHER_COHORT,
      apiKey: data?.amplitudeApiKey,
    }));

  const analytics = visitor
    .then(async ({ cohort, apiKey }) => {
      if (!apiKey) {
        console.warn("Amplitude tracking unavailable: API key missing.");
        return null;
      }
      const [loaded, replayLoaded] = await Promise.all(AMPLITUDE_SCRIPTS.map(loadScript));
      const amplitude = window.amplitude;
      if (!loaded || !amplitude) {
        console.warn("Amplitude tracking unavailable: SDK failed to load.");
        return null;
      }

      amplitude.add({
        name: "audience-cohort",
        type: "enrichment",
        execute: async (event) => {
          event.event_properties = { ...event.event_properties, audience_cohort: cohort };
          return event;
        },
      });
      if (replayLoaded && window.sessionReplay) {
        amplitude.add(window.sessionReplay.plugin({ sampleRate: 1 }));
      }
      await amplitude.init(apiKey).promise;
      amplitude.identify(new amplitude.Identify().set("audience_cohort", cohort));
      return amplitude;
    })
    .catch((error) => {
      console.error("Amplitude initialization failed:", error);
      return null;
    });

  // Calls made before Amplitude is ready are delivered, in order, once it is.
  const track = (name, properties) => {
    analytics.then((amplitude) => amplitude?.track(name, properties));
  };

  track("portfolio_viewed");

  emailLink?.addEventListener("click", () => track("email_clicked", { method: "mailto" }));

  /* The widget has no "opened" or "booked" events of its own. */
  const trackWidget = (widget, cohort) => {
    let interacted = false;
    let open = false;
    let observer;

    const markOpen = () => {
      if (!open) track("widget_opened");
      open = true;
    };
    const checkPanel = () => {
      if (!widget.shadowRoot?.querySelector(".sheet")) open = false;
      else if (interacted) markOpen();
    };
    const onInteraction = () => {
      interacted = true;
      if (!observer && widget.shadowRoot) {
        observer = new window.MutationObserver(checkPanel);
        observer.observe(widget.shadowRoot, { childList: true, subtree: true });
      }
    };

    widget.addEventListener("pointerdown", onInteraction, true);
    widget.addEventListener("keydown", onInteraction, true);
    widget.addEventListener("elevenlabs-convai:call", (event) => {
      // Voice-only layouts start a call without opening a panel.
      markOpen();
      // Needs a client tool named "meeting_booked" on the ElevenLabs agent,
      // called by the agent after the booking tool succeeds.
      const config = event.detail.config;
      config.clientTools = {
        ...config.clientTools,
        meeting_booked: () => {
          console.info("ElevenLabs meeting_booked client tool fired.");
          analytics
            .then((amplitude) => {
              if (!amplitude) {
                console.warn("Could not track meeting_booked: Amplitude is unavailable.");
                return;
              }
              return amplitude.track("meeting_booked", { audience_cohort: cohort }).promise;
            })
            .then((result) => {
              if (result && (result.code < 200 || result.code >= 300)) {
                console.warn("Amplitude rejected meeting_booked:", result.code, result.message);
              }
            })
            .catch((error) => console.error("Could not track meeting_booked:", error));
          return "Booking recorded";
        },
      };
    });
  };

  visitor.then(async ({ cohort }) => {
    const desktop = cohort === DESKTOP_COHORT;
    if (footerLink) footerLink.hidden = !desktop;
    if (!desktop) return;
    if (!(await loadScript("https://unpkg.com/@elevenlabs/convai-widget-embed"))) return;

    const widget = document.createElement("elevenlabs-convai");
    widget.setAttribute("agent-id", "agent_2201m27khgcjea59k46vr5ty0dq4");
    widget.setAttribute("aria-label", "Talk to an agent");
    trackWidget(widget, cohort);
    document.body.appendChild(widget);
  });
})();
