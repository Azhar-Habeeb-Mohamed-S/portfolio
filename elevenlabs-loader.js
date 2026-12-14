(() => {
  const desktop = window.matchMedia("(min-width: 1200px)");
  const footerLink = document.querySelector("#elevenlabs-footer-link");
  let widgetScriptPromise;
  let widget;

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

  const updateAvailability = async () => {
    if (!desktop.matches) {
      if (footerLink) footerLink.hidden = true;
      widget?.remove();
      widget = null;
      return;
    }

    if (footerLink) footerLink.hidden = false;

    await loadWidgetScript();

    if (!desktop.matches || widget) return;

    widget = document.createElement("elevenlabs-convai");
    widget.setAttribute("agent-id", "agent_2201m27khgcjea59k46vr5ty0dq4");
    widget.setAttribute("aria-label", "Talk to an agent");
    document.body.appendChild(widget);
  };

  desktop.addEventListener("change", updateAvailability);
  updateAvailability();
})();
