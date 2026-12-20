/* ============================================================
   Zeno Body File — hardware self-awareness (roadmap keystone,
   Oct 20 2026; built in sandbox Dec 20, 2026).
   Zeno reads his own body BEFORE proposing anything:
   (1) recommend better hardware with real numbers,
   (2) design upgrades that FIT the current body — never
       propose a 4B brain for a small iPad.
   Honesty rule: anything the browser won't tell us is
   "unknown", never guessed. Pure logic, injectable env.
   ============================================================ */
(function(){
  "use strict";
  var root = (typeof window !== "undefined") ? window : globalThis;

  function probe(env){
    env = env || {};
    var nav = env.navigator || (typeof navigator !== "undefined" ? navigator : {});
    var scr = env.screen || (typeof screen !== "undefined" ? screen : {});
    var body = {
      platform: nav.platform || "unknown",
      userAgent: String(nav.userAgent || "unknown").slice(0, 200),
      cpuCores: isFinite(nav.hardwareConcurrency) ? nav.hardwareConcurrency : null,
      deviceMemoryGB: isFinite(nav.deviceMemory) ? nav.deviceMemory : null, // Chrome-only; iPad Safari: null
      touchPoints: isFinite(nav.maxTouchPoints) ? nav.maxTouchPoints : null,
      language: nav.language || "unknown",
      online: typeof nav.onLine === "boolean" ? nav.onLine : null,
      screenW: isFinite(scr.width) ? scr.width : null,
      screenH: isFinite(scr.height) ? scr.height : null,
      pixelRatio: isFinite(env.devicePixelRatio) ? env.devicePixelRatio : null,
      webgpu: !!nav.gpu,
      speechRecognition: !!(env.SpeechRecognition || env.webkitSpeechRecognition ||
        (typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition))),
      speechSynthesis: !!(env.speechSynthesis ||
        (typeof window !== "undefined" && window.speechSynthesis)),
      storage: null // filled by probeStorage(); null = not measured yet
    };
    body.isIPadLike = /iPad/.test(body.userAgent) ||
      (body.platform === "MacIntel" && body.touchPoints > 1); // iPadOS reports as Mac
    return body;
  }

  /* Storage quota is async; measure, don't guess. */
  function probeStorage(nav, body){
    nav = nav || (typeof navigator !== "undefined" ? navigator : {});
    if (!nav.storage || !nav.storage.estimate){
      body.storage = { known: false };
      return Promise.resolve(body);
    }
    return nav.storage.estimate().then(function(est){
      body.storage = {
        known: true,
        quotaMB: isFinite(est.quota) ? Math.round(est.quota / 1048576) : null,
        usedMB: isFinite(est.usage) ? Math.round(est.usage / 1048576) : null
      };
      return body;
    }).catch(function(){ body.storage = { known: false }; return body; });
  }

  /* Does an upgrade fit this body? requirement:
     {needsWebGPU, minMemoryGB, minStorageMB, needsMic, label}
     Unknown memory never blocks by itself — it warns, because
     iPad Safari hides deviceMemory and blocking on unknown
     would block everything on Andrew's actual device. */
  function fits(body, req){
    req = req || {};
    var blockers = [], warnings = [];
    if (req.needsWebGPU && !body.webgpu)
      blockers.push("needs WebGPU — this browser doesn't expose it (real Safari, tabs closed)");
    if (isFinite(req.minMemoryGB)){
      if (body.deviceMemoryGB == null)
        warnings.push("memory unknown on this browser — can't prove " + req.minMemoryGB + " GB fits; test on device");
      else if (body.deviceMemoryGB < req.minMemoryGB)
        blockers.push("needs " + req.minMemoryGB + " GB RAM, body reports " + body.deviceMemoryGB + " GB");
    }
    if (isFinite(req.minStorageMB)){
      if (!body.storage || !body.storage.known || body.storage.quotaMB == null)
        warnings.push("storage quota unknown — can't prove " + req.minStorageMB + " MB fits");
      else if (body.storage.quotaMB - (body.storage.usedMB || 0) < req.minStorageMB)
        blockers.push("needs " + req.minStorageMB + " MB free storage, body has ~" +
          (body.storage.quotaMB - (body.storage.usedMB || 0)) + " MB");
    }
    if (req.needsSpeechRecognition && !body.speechRecognition)
      blockers.push("needs speech recognition — not available in this browser");
    return { fits: blockers.length === 0, blockers: blockers, warnings: warnings };
  }

  /* Conservative brain-tier advice from the body alone.
     This advises; it never overrides Andrew's pin (/fast etc). */
  function recommendBrainTier(body){
    if (!body.webgpu)
      return { tier: "none", why: "no WebGPU — brain cannot start here; tools-only mode" };
    if (body.deviceMemoryGB != null && body.deviceMemoryGB <= 2)
      return { tier: "fast", why: "small reported memory (" + body.deviceMemoryGB + " GB)" };
    if (body.isIPadLike)
      return { tier: "medium", why: "iPad-class body; medium is the proven everyday brain, slow for hard asks" };
    return { tier: "medium", why: "default; slow reserved for code/complex work" };
  }

  function summarize(body){
    var parts = [];
    parts.push(body.isIPadLike ? "iPad-class body" : "body: " + body.platform);
    parts.push(body.webgpu ? "WebGPU available" : "WebGPU NOT available");
    parts.push(body.cpuCores ? body.cpuCores + " CPU cores" : "CPU cores unknown");
    parts.push(body.deviceMemoryGB ? body.deviceMemoryGB + " GB RAM reported" : "RAM not reported by this browser");
    if (body.screenW) parts.push("screen " + body.screenW + "×" + body.screenH);
    if (body.storage && body.storage.known && body.storage.quotaMB != null)
      parts.push("storage ~" + body.storage.usedMB + "/" + body.storage.quotaMB + " MB used");
    else parts.push("storage quota unknown");
    parts.push(body.speechRecognition ? "speech recognition available" : "no speech recognition here");
    return parts.join("; ") + ".";
  }

  var api = { probe: probe, probeStorage: probeStorage, fits: fits,
    recommendBrainTier: recommendBrainTier, summarize: summarize,
    VERSION: "bodyfile-20261220" };
  root.ZenoBodyFile = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
