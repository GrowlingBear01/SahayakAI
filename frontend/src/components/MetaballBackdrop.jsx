import { useEffect, useRef } from "react";

const VERT = `#version 300 es
in vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_pointer;
uniform float u_energy;
uniform vec3 u_colorA;
uniform vec3 u_colorB;
uniform vec3 u_bg;
out vec4 outColor;

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
  vec2 ptr = (u_pointer - 0.5) * 1.4;
  float t = u_time * (0.28 + u_energy * 0.25);

  float field = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float angle = fi * 1.0472 + t * (0.35 + fi * 0.07);
    vec2 center = vec2(
      sin(angle * 0.8 + fi) * 0.48 + cos(t * 0.4 + fi * 2.1) * 0.16,
      cos(angle * 0.65 - fi * 0.7) * 0.34 + sin(t * 0.5 + fi * 1.3) * 0.14
    );
    center = mix(center, ptr, i == 0 ? 0.42 : 0.06);
    float r = 0.17 + 0.05 * sin(t + fi * 1.9) + u_energy * 0.025;
    vec2 d = uv - center;
    field += (r * r) / max(dot(d, d), 0.0025);
  }

  float body = smoothstep(0.85, 1.55, field);
  float core = smoothstep(1.35, 2.55, field);
  float rim = smoothstep(0.75, 1.05, field) - smoothstep(1.05, 1.5, field);

  // Ambient subtle radial glow behind center stage
  float vig = smoothstep(1.35, 0.15, length(uv));
  vec3 base = u_bg + mix(u_colorA, u_colorB, 0.5) * vig * 0.06;

  vec3 blobCol = mix(u_colorA, u_colorB, clamp(uv.x * 0.6 + 0.5 + 0.2 * sin(t), 0.0, 1.0));
  vec3 col = mix(base, blobCol * (0.48 + 0.25 * u_energy), body * 0.72);
  col += u_colorB * rim * (0.28 + 0.18 * u_energy);
  col += mix(u_colorA, vec3(1.0), 0.25) * core * (0.22 + 0.15 * u_energy);

  // Subtle film grain to prevent gradient banding
  float grain = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.015;
  col += grain;

  outColor = vec4(col, 1.0);
}`;

function paletteForState(state, needsApproval) {
  if (needsApproval) {
    return {
      a: [0.88, 0.42, 0.08], // Molten amber
      b: [0.99, 0.72, 0.24], // Warm gold
      bg: [0.04, 0.03, 0.05],
      energy: 0.75,
    };
  }
  if (state === "listening") {
    return {
      a: [0.03, 0.68, 0.62], // Electric emerald
      b: [0.18, 0.85, 0.96], // Bright cyan
      bg: [0.02, 0.04, 0.07],
      energy: 0.95,
    };
  }
  if (state === "working" || state === "processing") {
    return {
      a: [0.08, 0.52, 0.68], // Deep teal-cyan
      b: [0.95, 0.58, 0.2], // Active saffron
      bg: [0.02, 0.035, 0.06],
      energy: 0.85,
    };
  }
  return {
    a: [0.06, 0.44, 0.48], // Civic teal
    b: [0.82, 0.48, 0.18], // Subtle saffron glow
    bg: [0.024, 0.032, 0.05],
    energy: 0.25,
  };
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export default function MetaballBackdrop({ state = "idle", needsApproval = false }) {
  const canvasRef = useRef(null);
  const stateRef = useRef({ state, needsApproval });
  stateRef.current = { state, needsApproval };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return undefined;

    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      powerPreference: "low-power",
    });
    if (!gl) return undefined;

    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return undefined;

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return undefined;

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const posLoc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uPtr = gl.getUniformLocation(prog, "u_pointer");
    const uEnergy = gl.getUniformLocation(prog, "u_energy");
    const uColorA = gl.getUniformLocation(prog, "u_colorA");
    const uColorB = gl.getUniformLocation(prog, "u_colorB");
    const uBg = gl.getUniformLocation(prog, "u_bg");

    const ptr = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    const curA = [0.06, 0.44, 0.48];
    const curB = [0.82, 0.48, 0.18];
    const curBg = [0.024, 0.032, 0.05];
    let curEnergy = 0.25;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.floor(window.innerWidth * dpr * 0.65);
      const h = Math.floor(window.innerHeight * dpr * 0.65);
      canvas.width = Math.max(1, w);
      canvas.height = Math.max(1, h);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();

    const onPointer = (event) => {
      ptr.tx = event.clientX / Math.max(window.innerWidth, 1);
      ptr.ty = 1.0 - event.clientY / Math.max(window.innerHeight, 1);
    };

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointer, { passive: true });

    let raf = 0;
    const start = performance.now();
    const render = (now) => {
      if (document.hidden) {
        raf = requestAnimationFrame(render);
        return;
      }
      const target = paletteForState(stateRef.current.state, stateRef.current.needsApproval);
      const lerp = 0.035;
      for (let i = 0; i < 3; i += 1) {
        curA[i] += (target.a[i] - curA[i]) * lerp;
        curB[i] += (target.b[i] - curB[i]) * lerp;
        curBg[i] += (target.bg[i] - curBg[i]) * lerp;
      }
      curEnergy += (target.energy - curEnergy) * lerp;
      ptr.x += (ptr.tx - ptr.x) * 0.06;
      ptr.y += (ptr.ty - ptr.y) * 0.06;

      gl.useProgram(prog);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, (now - start) * 0.001);
      gl.uniform2f(uPtr, ptr.x, ptr.y);
      gl.uniform1f(uEnergy, curEnergy);
      gl.uniform3fv(uColorA, curA);
      gl.uniform3fv(uColorB, curB);
      gl.uniform3fv(uBg, curBg);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return (
    <div
      className="backdrop-layer"
      data-state={needsApproval ? "approval" : state}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="backdrop-canvas" />
      <div className="backdrop-grid" />
    </div>
  );
}
