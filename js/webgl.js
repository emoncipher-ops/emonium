/* Emonium hero — WebGL2 motion graphics.
   Flowing fbm aurora shader, mouse-reactive. Falls back to CSS motion
   (see .hero.webgl-fallback in style.css) when WebGL2 is unavailable. */
(function () {
  var rafId = null;
  var running = false;
  var destroyed = true;

  var VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

  var FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.55;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    v += amp * noise(p);
    p = rot * p * 2.03;
    amp *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = uv;
  p.x *= aspect;

  float t = uTime * 0.055;
  vec2 m = (uMouse - 0.5) * 0.55;

  /* domain-warped fbm — the flowing "ink in water" motion */
  vec2 q = vec2(fbm(p * 2.1 + vec2(0.0, t * 0.7) + m),
                fbm(p * 2.1 + vec2(5.2, 1.3) - vec2(t * 0.5, 0.0) - m));
  vec2 r = vec2(fbm(p * 2.4 + 2.4 * q + vec2(1.7, 9.2) + vec2(t * 0.8, -t * 0.4) + m * 1.6),
                fbm(p * 2.4 + 2.4 * q + vec2(8.3, 2.8) - vec2(t * 0.3, t * 0.6) - m * 1.2));
  float f = fbm(p * 2.4 + 2.6 * r);

  /* palette: deep ink -> teal silk -> antique gold */
  vec3 ink   = vec3(0.031, 0.035, 0.051);
  vec3 teal  = vec3(0.043, 0.337, 0.294);
  vec3 gold  = vec3(0.902, 0.702, 0.302);
  vec3 cream = vec3(0.965, 0.839, 0.541);

  vec3 col = ink;
  col = mix(col, teal, smoothstep(0.22, 0.75, f) * 0.75);
  col = mix(col, gold, smoothstep(0.52, 0.92, length(q) * 0.62 + f * 0.38) * 0.8);
  col = mix(col, cream, smoothstep(0.72, 1.15, f + length(r) * 0.35) * 0.45);

  /* diagonal light bands sweeping slowly across */
  float band = sin((uv.x + uv.y * 1.4) * 3.14159 + uTime * 0.07) * 0.5 + 0.5;
  col += gold * pow(band, 6.0) * 0.10;

  /* vignette so hero text stays readable */
  float vig = smoothstep(1.25, 0.35, length(uv - vec2(0.5, 0.46)));
  col *= mix(0.45, 1.0, vig);
  col += ink * (1.0 - vig) * 0.35;

  /* gentle grain */
  col += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.022;

  fragColor = vec4(col, 1.0);
}`;

  function compile(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn('[EmoniumGL]', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function init(canvas) {
    stop();
    if (!canvas) return false;

    var hero = canvas.closest ? canvas.closest('.hero') : null;
    var gl = null;
    try { gl = canvas.getContext('webgl2', { antialias: false, alpha: false }); } catch (e) { gl = null; }

    if (!gl) {
      if (hero) hero.classList.add('webgl-fallback');
      var chip = document.querySelector('[data-gl-chip]');
      if (chip) { chip.classList.add('bad'); chip.innerHTML = '<span class="ok"></span> WebGL2 unavailable — CSS motion fallback active'; }
      return false;
    }
    if (hero) hero.classList.remove('webgl-fallback');

    var vs = compile(gl, gl.VERTEX_SHADER, VERT);
    var fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;

    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('[EmoniumGL]', gl.getProgramInfoLog(prog));
      return false;
    }
    gl.useProgram(prog);

    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    /* one fullscreen triangle */
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    var uRes = gl.getUniformLocation(prog, 'uRes');
    var uTime = gl.getUniformLocation(prog, 'uTime');
    var uMouse = gl.getUniformLocation(prog, 'uMouse');

    var mouse = { x: 0.5, y: 0.5 };
    var smooth = { x: 0.5, y: 0.5 };
    function onMove(e) {
      var r = canvas.getBoundingClientRect();
      mouse.x = (e.clientX - r.left) / Math.max(r.width, 1);
      mouse.y = 1 - (e.clientY - r.top) / Math.max(r.height, 1);
    }
    window.addEventListener('pointermove', onMove, { passive: true });

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      var w = Math.floor(canvas.clientWidth * dpr);
      var h = Math.floor(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w; canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    }

    var visible = true;
    var io = ('IntersectionObserver' in window)
      ? new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; }, { threshold: 0.02 })
      : null;
    if (io) io.observe(canvas);

    var start = performance.now();
    destroyed = false;
    running = true;

    function frame(now) {
      if (destroyed) return;
      rafId = requestAnimationFrame(frame);
      if (!visible || document.hidden) return;
      resize();
      smooth.x += (mouse.x - smooth.x) * 0.045;
      smooth.y += (mouse.y - smooth.y) * 0.045;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, (now - start) / 1000);
      gl.uniform2f(uMouse, smooth.x, smooth.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    rafId = requestAnimationFrame(frame);

    canvas._emoniumCleanup = function () {
      destroyed = true; running = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      if (io) io.disconnect();
      try { gl.deleteProgram(prog); gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteBuffer(buf); gl.deleteVertexArray(vao); } catch (e) {}
    };
    return true;
  }

  function stop() {
    var c = document.getElementById('glCanvas');
    if (c && c._emoniumCleanup) { c._emoniumCleanup(); c._emoniumCleanup = null; }
    running = false;
  }

  window.EmoniumGL = { init: init, stop: stop, isRunning: function () { return running; } };
})();
