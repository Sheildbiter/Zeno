/* ============================================================
   Zeno Ears Lite — Phase-1 audio facts (ears plan, Oct 13;
   sandbox Dec 20, 2026). Pure PCM analysis, on-device:
   duration, loudness (RMS/peak), energy curve, onset count,
   and a bounded tempo estimate from onset autocorrelation.
   Honest scope: this is NOT Essentia. No key/chords/lyrics,
   no stem separation, no song ID. Tempo is an estimate with
   a confidence number, never a promise. Raw audio never
   leaves the device — this module has no network code.
   ============================================================ */
(function(){
  "use strict";
  var root = (typeof window !== "undefined") ? window : globalThis;

  function analyzePCM(samples, sampleRate){
    if (!samples || !samples.length || !isFinite(sampleRate) || sampleRate <= 0)
      throw new Error("analyzePCM needs samples and a sample rate");
    var n = samples.length;
    var sumSq = 0, peak = 0, crossings = 0;
    for (var i = 0; i < n; i++){
      var s = samples[i];
      sumSq += s * s;
      if (Math.abs(s) > peak) peak = Math.abs(s);
      if (i > 0 && ((samples[i-1] < 0 && s >= 0) || (samples[i-1] >= 0 && s < 0))) crossings++;
    }
    var rms = Math.sqrt(sumSq / n);

    // Energy envelope in 10 ms hops -> onset detection (energy jumps)
    var hop = Math.max(1, Math.round(sampleRate * 0.01));
    var frames = Math.floor(n / hop);
    var env = new Float64Array(frames);
    for (var f = 0; f < frames; f++){
      var acc = 0;
      for (var j = 0; j < hop; j++){ var v = samples[f * hop + j]; acc += v * v; }
      env[f] = Math.sqrt(acc / hop);
    }
    var onsets = [];
    var refractory = 12; // 120 ms minimum between onsets
    var lastOnset = -refractory;
    for (var k = 2; k < frames; k++){
      var prev = (env[k-1] + env[k-2]) / 2;
      if (env[k] > 0.08 && env[k] > prev * 2.2 && k - lastOnset >= refractory){
        onsets.push(k * 0.01); // seconds
        lastOnset = k;
      }
    }

    // Tempo: autocorrelate onset train over 40–200 BPM lags.
    var tempo = null, tempoConfidence = 0;
    if (onsets.length >= 4){
      var dur = n / sampleRate;
      var binSec = 0.01, bins = Math.ceil(dur / binSec);
      var train = new Float64Array(bins);
      onsets.forEach(function(t){ train[Math.min(bins - 1, Math.floor(t / binSec))] = 1; });
      var bestLag = 0, bestScore = 0, totalScore = 0, lagCount = 0;
      for (var bpm = 40; bpm <= 200; bpm += 1){
        var lag = Math.round((60 / bpm) / binSec);
        var score = 0;
        for (var b = 0; b + lag < bins; b++) score += train[b] * train[b + lag];
        totalScore += score; lagCount++;
        if (score > bestScore){ bestScore = score; bestLag = lag; }
      }
      if (bestScore > 0){
        tempo = Math.round(60 / (bestLag * binSec));
        var mean = totalScore / lagCount;
        tempoConfidence = Math.max(0, Math.min(1, (bestScore - mean) / bestScore));
      }
    }

    // Energy curve: 20 buckets, normalized 0..1 (for "energy arc" talk)
    var buckets = 20, curve = [];
    for (var q = 0; q < buckets; q++){
      var start = Math.floor(q * frames / buckets), end = Math.floor((q + 1) * frames / buckets);
      var m = 0;
      for (var w = start; w < end; w++) if (env[w] > m) m = env[w];
      curve.push(peak > 0 ? Math.round(100 * m / peak) / 100 : 0);
    }

    return {
      durationSec: Math.round(100 * n / sampleRate) / 100,
      rms: Math.round(10000 * rms) / 10000,
      peak: Math.round(10000 * peak) / 10000,
      zeroCrossingRate: Math.round(10000 * crossings / n) / 10000,
      onsetCount: onsets.length,
      onsetsSec: onsets.map(function(t){ return Math.round(100 * t) / 100; }),
      tempoBpmEstimate: tempo,
      tempoConfidence: Math.round(100 * tempoConfidence) / 100,
      energyCurve: curve
    };
  }

  function describe(a){
    return "Audio facts (measured on-device): " + a.durationSec + "s long, " +
      "loudness RMS " + a.rms + " (peak " + a.peak + "), " + a.onsetCount + " strong onsets" +
      (a.tempoBpmEstimate
        ? ", tempo estimate ~" + a.tempoBpmEstimate + " BPM (confidence " +
          Math.round(a.tempoConfidence * 100) + "% — an estimate, not a promise)"
        : ", no reliable tempo found") +
      ". I can't hear lyrics, key, or chords yet — those need the bigger ears build.";
  }

  var api = { analyzePCM: analyzePCM, describe: describe, VERSION: "ears-lite-20261220" };
  root.ZenoEarsLite = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
