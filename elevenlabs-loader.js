(() => {
  const desktop = window.matchMedia("(min-width: 1200px)");
  const footerLink = document.querySelector("#elevenlabs-footer-link");
  const eligibilityEndpoint =
    window.location.origin === "https://azhar-habeeb-mohamed-s.github.io"
      ? "https://portfolio-mu-five-g7pjgnktnh.vercel.app/api/elevenlabs-eligibility"
      : "/api/elevenlabs-eligibility";
  let widgetScriptPromise;
  let locationEligibilityPromise;
  let widget;

  const loadWidgetScript = () => {
    widgetScriptPromise ??= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://unpkg.com/@elevenlabs/convai-widget-embed";
      script.async = true;
      script.addEventListener("load", () => resolve(true), { once: true });
      script.addEventListener("error", reject, { once: true });
      document.head.appendChild(script);
    }).catch(() => {
      widgetScriptPromise = null;
      return false;
    });

    return widgetScriptPromise;
  };

  const isEligibleLocation = () => {
    locationEligibilityPromise ??= fetch(eligibilityEndpoint, {
      headers: { Accept: "application/json" },
    })
      .then((response) => (response.ok ? response.json() : { eligible: false }))
      .then((data) => data?.eligible === true)
      .catch(() => false);

    return locationEligibilityPromise;
  };

  const updateAvailability = async () => {
    if (!desktop.matches) {
      if (footerLink) footerLink.hidden = true;
      widget?.remove();
      widget = null;
      return;
    }

    const eligibleLocation = await isEligibleLocation();

    if (!desktop.matches || !eligibleLocation) {
      if (footerLink) footerLink.hidden = true;
      widget?.remove();
      widget = null;
      return;
    }

    if (footerLink) footerLink.hidden = false;

    const loaded = await loadWidgetScript();

    if (!desktop.matches || !eligibleLocation || !loaded || widget) return;

    widget = document.createElement("elevenlabs-convai");
    widget.setAttribute("agent-id", "agent_2201m27khgcjea59k46vr5ty0dq4");
    widget.setAttribute("aria-label", "Talk to an agent");
    document.body.appendChild(widget);
  };

  desktop.addEventListener("change", updateAvailability);
  updateAvailability();
})();
