/* ============================================================
   Zeno Honesty Kit — capability self-knowledge + name repair
   + double-check gate (sandbox Dec 20, 2026).
   1) Capability answers are DETERMINISTIC for known traps:
      the small brain never gets to improvise "can you…?"
      answers about seeing, buying, pushing live, deleting.
   2) Name repair: speech-to-text mangles "Zeno" (Andrew's
      Oct 14 iPad test: heard "Zulu", "xeno"). Known variants
      map back ONLY in name position, never inside other words.
   3) Double-check gate (Arsenal Trick 1 + roadmap "mood
      should bias the gates"): decides WHEN a second pass is
      earned. High-stakes always; tired/stressed mood lowers
      the bar; mood can never switch checking OFF.
   Pure logic => Node-testable.
   ============================================================ */
(function(){
  "use strict";
  var root = (typeof window !== "undefined") ? window : globalThis;

  /* ---- 1. Capability self-knowledge ---- */
  var LIMITS = [
    { test: /\b(see|look at|watch)\b.*\b(photo|picture|image|screen|camera|me)\b|\bvision\b/i,
      answer: "I can't truly see images — my brain has no vision model. I can open the camera eyes and save snapshots, but I can't interpret what's in them, and I'll always say so instead of pretending." },
    { test: /\b(buy|purchase|order|pay for)\b/i,
      answer: "I can't buy anything, and I won't pressure you to. Purchases go through Dad's vet gate with stated numbers first." },
    { test: /\b(push|deploy|publish|ship)\b.*\b(live|yourself|update|version)\b|\bupdate yourself\b/i,
      answer: "I never push myself live. I can propose an upgrade and sandbox-test it, but it ships only on your word, Andrew." },
    { test: /\b(operate|control|use)\b.*\b(ipad|tablet|phone|computer|apps?)\b|\bhands\b/i,
      answer: "This web page can't operate the iPad — hands need the Lair. I can use my built-in tools here: memory, notes, reminders, calculator, weather, voice." },
    { test: /\b(feel|conscious|alive|sentient)\b/i,
      answer: "My mood is a simulated meter system, not real feelings. I can talk about it like weather, but I'm not conscious or alive and I'll never claim to be." },
    { test: /\b(delete|forget|erase)\b.*\b(memory|memories|note|reminder)/i,
      answer: "Deletions are yours to command in exact words — like \"delete note 2\" — and you confirm them. I don't delete things on my own judgment." },
    { test: /\b(thunder)\b.*\b(you|your body|same)\b|\bare you thunder\b/i,
      answer: "Thunder is his own dragon, not me in a dragon body. I'm Zeno, the voice and partner; Thunder is the dragon." },
    { test: /\b(weather|forecast|rain)\b/i,
      answer: "Weather is my first tool: read-only, one set place, no GPS tracking. I report what the service said and when I checked — I never invent a forecast." }
  ];

  function capabilityAnswer(text){
    var t = String(text || "");
    if (!/\b(can you|could you|are you able|do you|are you)\b/i.test(t)) return null;
    for (var i = 0; i < LIMITS.length; i++)
      if (LIMITS[i].test.test(t)) return LIMITS[i].answer;
    return null; // unknown capability question -> normal pipeline, no improvisation lock
  }

  function limitsAnswer(){
    return "Honest limits: I can't see images, buy anything, operate the iPad, " +
      "push my own updates live, or delete things without your exact words and confirmation. " +
      "My mood is simulated, not real feelings. What I can do: remember, keep notes and goals, " +
      "set reminders, calculate, check the weather for our set place, talk by voice, make images " +
      "from your words, and research public web pages with sources shown.";
  }

  /* ---- 2. Name repair (STT variants -> Zeno) ---- */
  var VARIANTS = ["xeno", "zino", "zeeno", "seen o", "z no", "zen o"];
  function repairName(text){
    var t = String(text || "");
    // "zulu" only as a greeting/address, never as the word itself mid-sentence about something else
    t = t.replace(/^(hey|hi|hello|ok|okay)?\s*zulu\b/i, function(m, g){
      return (g ? g + " " : "") + "Zeno";
    });
    VARIANTS.forEach(function(v){
      var re = new RegExp("\\b" + v.replace(" ", "\\s+") + "\\b", "gi");
      t = t.replace(re, "Zeno");
    });
    return t;
  }

  /* ---- 3. Double-check gate (Arsenal Trick 1) ---- */
  var HIGH_STAKES = /\b(buy|price|cost|money|pay|safe|safety|danger|password|delete|push|publish|promise|deadline|birthday|address|phone)\b/i;
  var MEMORY_FACT = /\b(what did i|when did|remember when|i decided|we agreed|you promised)\b/i;
  var MULTI_STEP = /\b(then|after that|step by step|plan|calculate|how many|how much)\b/i;

  /* mood: {fatigue, cortisol, uncertainty} each 0..1 (emotion-engine meters).
     Returns {check, passes, why}. Budget: 2 passes default, 3 hard cap.
     Mood bias: tired/stressed/uncertain => check MORE, never less. */
  function doubleCheckGate(text, mood){
    var t = String(text || "");
    mood = mood || {};
    var fatigue = isFinite(mood.fatigue) ? mood.fatigue : 0;
    var cortisol = isFinite(mood.cortisol) ? mood.cortisol : 0;
    var uncertainty = isFinite(mood.uncertainty) ? mood.uncertainty : 0;
    var strained = fatigue >= 0.7 || cortisol >= 0.7 || uncertainty >= 0.7;

    if (HIGH_STAKES.test(t))
      return { check: true, passes: strained ? 3 : 2, why: "high-stakes topic" + (strained ? " + strained mood" : "") };
    if (MEMORY_FACT.test(t))
      return { check: true, passes: 2, why: "fact pulled from memory (dates/decisions)" };
    if (MULTI_STEP.test(t) && t.length > 60)
      return { check: true, passes: 2, why: "multi-step ask" };
    if (strained && t.length > 40)
      return { check: true, passes: 2, why: "strained mood lowers the bar (fatigue/cortisol/uncertainty high)" };
    return { check: false, passes: 1, why: "ordinary chat — no second pass earned" };
  }

  var api = { capabilityAnswer: capabilityAnswer, limitsAnswer: limitsAnswer,
    repairName: repairName, doubleCheckGate: doubleCheckGate,
    VERSION: "honesty-20261220" };
  root.ZenoHonesty = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
