(() => {
  const desktop = window.matchMedia("(min-width: 1200px)");
  let countryPromise;
  let widgetScriptPromise;
  let widget;

  const getCountry = () => {
    countryPromise ??= fetch("/api/country", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => (data?.country || "").toUpperCase())
      .catch(() => "");

    return countryPromise;
  };

  const loadWidgetScript = () => {
    widgetScriptPromise ??= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://unpkg.com/@elevenlabs/convai-widget-embed";
      script.async = true;
      script.addEventListener("load", resolve, { once: true });
      script.addEventListener("error", reject, { once: true });
      document.head.appendChild(script);
    }).catch(() => {
      widgetScriptPromise = null;
    });

    return widgetScriptPromise;
  };

  const updateWidget = async () => {
    if (!desktop.matches) {
      widget?.remove();
      widget = null;
      return;
    }

    if ((await getCountry()) !== "HK" || !desktop.matches) return;
    await loadWidgetScript();

    if (!desktop.matches || widget) return;

    widget = document.createElement("elevenlabs-convai");
    widget.setAttribute("agent-id", "agent_2201m27khgcjea59k46vr5ty0dq4");
    widget.setAttribute("aria-label", "Talk to an agent");
    document.body.appendChild(widget);
  };

  desktop.addEventListener("change", updateWidget);
  updateWidget();
})();
