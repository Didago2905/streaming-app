/* Laboratorio aislado: diagnóstico y envío manual, sin reproducción ni almacenamiento local. */
(function () {
  "use strict";
  var latestSnapshot = null;
  var sending = false;
  var sendButton = document.getElementById("send-snapshot");
  var runButton = document.getElementById("run-diagnostic");
  var sendStatus = document.getElementById("send-status");

  sendButton.addEventListener("click", function () {
    if (!latestSnapshot || sending) return;
    sending = true;
    sendButton.disabled = true;
    runButton.disabled = true;
    sendStatus.textContent = "ENVIANDO";
    // Capturar el último resultado; no volver a ejecutar el diagnóstico al enviar.
    Promise.resolve().then(function () {
      return fetch("/api/laboratorio/snapshots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(latestSnapshot)
      });
    }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    }).then(function (result) {
      if (result.success !== true || typeof result.snapshot !== "string") {
        throw new Error("Respuesta del servidor no válida");
      }
      sendStatus.textContent = "GUARDADO: " + result.snapshot;
    }).catch(function (error) {
      sendStatus.textContent = "ERROR: " + error.message + ". Puedes volver a intentar el envío.";
    }).then(function () {
      sending = false;
      sendButton.disabled = false;
      runButton.disabled = false;
    });
  });

  function query(read) {
    try {
      var value = read();
      return value === undefined || value === null
        ? { status: "NO DISPONIBLE", value: null }
        : { status: "OK", value: value };
    } catch (error) {
      return { status: "ERROR AL CONSULTAR", error: { name: error.name, message: error.message } };
    }
  }

  function presence(read) {
    var result = query(read);
    if (result.status !== "ERROR AL CONSULTAR") {
      result.status = result.value ? "API PRESENTE" : "API NO DISPONIBLE";
    }
    return result;
  }

  function render(id, entries) {
    var target = document.getElementById(id);
    target.textContent = "";
    Object.keys(entries).forEach(function (label) {
      var result = entries[label];
      var row = document.createElement("div");
      row.className = "row";
      var term = document.createElement("dt");
      var detail = document.createElement("dd");
      term.textContent = label;
      detail.textContent = result.status === "OK" ? JSON.stringify(result.value)
        : result.status === "ERROR AL CONSULTAR"
          ? result.status + ": " + result.error.name + " — " + result.error.message
          : result.status;
      row.appendChild(term);
      row.appendChild(detail);
      target.appendChild(row);
    });
  }

  document.getElementById("run-diagnostic").addEventListener("click", async function () {
    if (sending) return;
    runButton.disabled = true;
    latestSnapshot = null;
    sendButton.disabled = true;
    // Elemento desconectado, sin src; cada ejecución produce un snapshot nuevo.
    var videoResult = query(function () { return document.createElement("video"); });
    var video = videoResult.value;
    function videoProperty(name) {
      if (!video) throw new Error("No se pudo crear el elemento video");
      return video[name] !== undefined && video[name] !== null;
    }

    var environment = {};
    [
      ["location.href", function () { return location.href; }],
      ["navigator.userAgent", function () { return navigator.userAgent; }],
      ["navigator.platform", function () { return navigator.platform; }],
      ["navigator.language", function () { return navigator.language; }],
      ["navigator.languages", function () { return navigator.languages; }],
      ["navigator.hardwareConcurrency", function () { return navigator.hardwareConcurrency; }],
      ["navigator.deviceMemory", function () { return navigator.deviceMemory; }],
      ["screen.width", function () { return screen.width; }],
      ["screen.height", function () { return screen.height; }],
      ["window.innerWidth", function () { return window.innerWidth; }],
      ["window.innerHeight", function () { return window.innerHeight; }],
      ["window.devicePixelRatio", function () { return window.devicePixelRatio; }],
      ["window.isSecureContext", function () { return window.isSecureContext; }],
      ["clientDate", function () { return new Date().toString(); }],
      ["clientDateISO", function () { return new Date().toISOString(); }]
    ].forEach(function (entry) { environment[entry[0]] = query(entry[1]); });

    var media = {};
    [
      ["HTMLVideoElement", function () { return typeof window.HTMLVideoElement !== "undefined"; }],
      ["HTMLMediaElement", function () { return typeof window.HTMLMediaElement !== "undefined"; }],
      ["video.audioTracks", function () { return videoProperty("audioTracks"); }],
      ["video.textTracks", function () { return videoProperty("textTracks"); }],
      ["video.videoTracks", function () { return videoProperty("videoTracks"); }],
      ["MediaSource", function () { return typeof window.MediaSource !== "undefined"; }],
      ["MediaCapabilities", function () { return typeof window.MediaCapabilities !== "undefined"; }],
      ["navigator.mediaCapabilities", function () { return navigator.mediaCapabilities != null; }],
      ["navigator.mediaSession", function () { return navigator.mediaSession != null; }],
      ["Fullscreen API (requestFullscreen)", function () { return typeof document.documentElement.requestFullscreen === "function"; }],
      ["Picture-in-Picture (requestPictureInPicture)", function () { return videoProperty("requestPictureInPicture") && typeof video.requestPictureInPicture === "function"; }],
      ["navigator.getGamepads", function () { return typeof navigator.getGamepads === "function"; }]
    ].forEach(function (entry) { media[entry[0]] = presence(entry[1]); });

    var codecs = {};
    var mse = {};
    [
      "video/mp4", 'video/mp4; codecs="avc1.640028"',
      'audio/mp4; codecs="mp4a.40.2"', "video/webm",
      'video/webm; codecs="vp9"', 'audio/webm; codecs="opus"'
    ].forEach(function (type) {
      codecs[type] = query(function () {
        if (!video) throw new Error("No se pudo crear el elemento video");
        return video.canPlayType(type);
      });
      mse[type] = query(function () {
        if (typeof window.MediaSource === "undefined" ||
            typeof window.MediaSource.isTypeSupported !== "function") return undefined;
        return window.MediaSource.isTypeSupported(type);
      });
    });

    var input = {};
    ["KeyboardEvent", "PointerEvent", "TouchEvent"].forEach(function (name) {
      input[name] = presence(function () { return typeof window[name] !== "undefined"; });
    });
    input["navigator.getGamepads"] = presence(function () { return typeof navigator.getGamepads === "function"; });

    // Experimento 3C: capacidad declarada; no valida el ASC ni segmentos concretos.
    var aacCapabilities = {};
    for (var config of [{channels: "2", samplerate: 48000, bitrate: 128918},
      {channels: "2", samplerate: 44100, bitrate: 130035},
      {channels: "6", samplerate: 48000, bitrate: 394112}]) {
      var configuration = {type: "media-source", audio: {contentType: 'audio/mp4; codecs="mp4a.40.2"', ...config}};
      var label = "AAC LC " + config.channels + "ch / " + config.samplerate;
      try {
        if (!navigator.mediaCapabilities || typeof navigator.mediaCapabilities.decodingInfo !== "function") {
          aacCapabilities[label] = {status: "NO DISPONIBLE", configuration: configuration};
        } else {
          var info = await navigator.mediaCapabilities.decodingInfo(configuration);
          aacCapabilities[label] = {status: "OK", value: {configuration: configuration,
            supported: info.supported, smooth: info.smooth, powerEfficient: info.powerEfficient}};
        }
      } catch (error) {
        aacCapabilities[label] = {status: "ERROR AL CONSULTAR", configuration: configuration,
          error: {name: error.name, message: error.message}};
      }
    }
    var snapshot = { environment: environment, media: media, codecs: codecs, mse: mse, input: input, aacCapabilities: aacCapabilities };
    Object.keys(snapshot).forEach(function (section) { render(section, snapshot[section]); });
    document.getElementById("snapshot").textContent = JSON.stringify(snapshot, null, 2);
    document.getElementById("results").hidden = false;
    document.getElementById("status").textContent = "Diagnóstico completado. Snapshot del cliente: " + environment.clientDate.value;
    latestSnapshot = snapshot;
    runButton.disabled = false;
    sendButton.disabled = false;
    sendStatus.textContent = "LISTO PARA ENVIAR";
  });
})();
