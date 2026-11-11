import * as THREE from 'three';
import gsap from 'gsap';

/**
 * Port of the <script> block from v3.html (Three.js aura + sparkles + GSAP parallax).
 * Returns a cleanup function.
 */
export default function initHeroEffects() {
  const canvas = document.getElementById('fx-canvas');
  const heroSection = document.getElementById('hero');
  const heroBg = document.getElementById('heroBgImage');
  if (!canvas || !heroSection) return () => {};

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, heroSection.clientWidth / heroSection.clientHeight, 0.1, 1000);
  camera.position.z = 12;

  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(heroSection.clientWidth, heroSection.clientHeight, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  function getWorldDimensions() {
    const vFOV = THREE.MathUtils.degToRad(camera.fov);
    const height = 2 * Math.tan(vFOV / 2) * camera.position.z;
    const width = height * camera.aspect;
    return { width, height };
  }
  let worldDim = getWorldDimensions();

  const auraVertexShader = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const auraFragmentShader = `
    uniform float uTime;
    uniform float uSpeed;
    uniform float uIntensity;
    uniform float uSide;
    uniform vec3 uColorCore;
    uniform vec3 uColorEdge;
    uniform float uSeed;
    varying vec2 vUv;

    vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
    vec3 permute(vec3 x) { return mod289(((x*34.0)+1.0)*x); }

    float snoise(vec2 v) {
      const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
      vec2 i  = floor(v + dot(v, C.yy));
      vec2 x0 = v - i + dot(i, C.xx);
      vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
      vec4 x12 = x0.xyxy + C.xxzz;
      x12.xy -= i1;
      i = mod289(i);
      vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
      vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
      m = m*m; m = m*m;
      vec3 x = 2.0 * fract(p * C.www) - 1.0;
      vec3 h = abs(x) - 0.5;
      vec3 ox = floor(x + 0.5);
      vec3 a0 = x - ox;
      m *= 1.79284291400159 - 0.85373472095314 * (a0*a0 + h*h);
      vec3 g;
      g.x  = a0.x  * x0.x  + h.x  * x0.y;
      g.yz = a0.yz * x12.xz + h.yz * x12.yw;
      return 130.0 * dot(m, g);
    }

    float fbm(vec2 p) {
      float f = 0.0;
      float w = 0.5;
      for (int i = 0; i < 3; i++) {
        f += w * snoise(p);
        p *= 2.0; w *= 0.5;
      }
      return f;
    }

    void main() {
      vec2 uv = vUv;
      if (uSide > 0.0) uv.x = 1.0 - uv.x;

      vec2 charCenter = vec2(0.35 + uv.y * 0.15, 0.38);
      vec2 delta = uv - charCenter;
      delta.x *= 1.3; delta.y *= 0.85;
      float dist = length(delta);

      float innerHollow = smoothstep(0.18, 0.35, dist);
      float outerFade = 1.0 - smoothstep(0.28, 0.50, dist);
      float outlineRing = innerHollow * outerFade;

      float flowTime = uTime * uSpeed * 0.5;
      vec2 noiseUV = uv * 2.8 - flowTime;
      float n = fbm(noiseUV + uSeed) * 0.5 + 0.5;

      float energyAura = outlineRing * smoothstep(0.3, 0.65, n) * uIntensity * 0.55;
      vec3 col = mix(uColorCore, uColorEdge, smoothstep(0.15, 0.8, energyAura));

      float edgeMask = smoothstep(0.0, 0.08, uv.x) * smoothstep(1.0, 0.9, uv.x)
                     * smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.9, uv.y);

      float alpha = clamp(energyAura * edgeMask * 0.45, 0.0, 0.4);
      gl_FragColor = vec4(col, alpha);
    }
  `;

  function createAuraMaterial(coreHex, edgeHex, side, seed) {
    return new THREE.ShaderMaterial({
      vertexShader: auraVertexShader,
      fragmentShader: auraFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: 0.6 },
        uIntensity: { value: 0.6 },
        uSide: { value: side },
        uColorCore: { value: new THREE.Color(coreHex) },
        uColorEdge: { value: new THREE.Color(edgeHex) },
        uSeed: { value: seed }
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
  }

  const blueAuraMat = createAuraMaterial('#7dd3fc', '#0077ff', -1.0, 1.3);
  const redAuraMat = createAuraMaterial('#fca5a5', '#dc2626', 1.0, 5.6);

  const auraGeo = new THREE.PlaneGeometry(1, 1, 32, 32);
  const blueAuraMesh = new THREE.Mesh(auraGeo, blueAuraMat);
  const redAuraMesh = new THREE.Mesh(auraGeo, redAuraMat);
  scene.add(blueAuraMesh, redAuraMesh);

  function positionAuraPlanes() {
    const basePlaneW = worldDim.width * 0.38;
    const basePlaneH = worldDim.height * 0.75;
    blueAuraMesh.scale.set(basePlaneW, basePlaneH, 1);
    blueAuraMesh.position.set(-worldDim.width * 0.33, -worldDim.height * 0.08, 0);
    redAuraMesh.scale.set(basePlaneW, basePlaneH, 1);
    redAuraMesh.position.set(worldDim.width * 0.33, -worldDim.height * 0.08, 0);
  }
  positionAuraPlanes();

  // Subtle Soft Particles
  const SPARKLE_COUNT = 160;
  const sparkleGeometry = new THREE.BufferGeometry();
  const posArr = new Float32Array(SPARKLE_COUNT * 3);
  const colArr = new Float32Array(SPARKLE_COUNT * 3);
  const sizeArr = new Float32Array(SPARKLE_COUNT);
  const alphaArr = new Float32Array(SPARKLE_COUNT);
  const sparkleData = [];

  const blueCols = [new THREE.Color('#38bdf8'), new THREE.Color('#7dd3fc')];
  const redCols = [new THREE.Color('#f87171'), new THREE.Color('#fb923c')];

  function spawnSparkle(i, initial = false) {
    const isBlue = i < SPARKLE_COUNT / 2;
    const sideSign = isBlue ? -1 : 1;
    const x = sideSign * (worldDim.width * (0.28 + Math.random() * 0.12));
    const y = -worldDim.height * (0.35 - Math.random() * 0.5);

    posArr[i * 3] = x;
    posArr[i * 3 + 1] = initial ? y + Math.random() * worldDim.height * 0.25 : y;
    posArr[i * 3 + 2] = (Math.random() - 0.5) * 1.5;

    const col = (isBlue ? blueCols : redCols)[Math.floor(Math.random() * 2)];
    colArr[i * 3] = col.r; colArr[i * 3 + 1] = col.g; colArr[i * 3 + 2] = col.b;

    sizeArr[i] = 0.04 + Math.random() * 0.08;
    alphaArr[i] = 0.0;

    sparkleData[i] = {
      vx: (Math.random() - 0.5) * 0.008 - sideSign * 0.003,
      vy: 0.01 + Math.random() * 0.02,
      vz: (Math.random() - 0.5) * 0.008,
      life: initial ? Math.random() * 50 : 0,
      maxLife: 60 + Math.random() * 60,
      baseSize: sizeArr[i]
    };
  }

  for (let i = 0; i < SPARKLE_COUNT; i++) spawnSparkle(i, true);

  sparkleGeometry.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  sparkleGeometry.setAttribute('aColor', new THREE.BufferAttribute(colArr, 3));
  sparkleGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizeArr, 1));
  sparkleGeometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphaArr, 1));

  const sparkleMaterial = new THREE.ShaderMaterial({
    vertexShader: `
      attribute float aSize; attribute vec3 aColor; attribute float aAlpha;
      varying vec3 vColor; varying float vAlpha;
      void main() {
        vColor = aColor; vAlpha = aAlpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (200.0 / -mvPosition.z);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor; varying float vAlpha;
      void main() {
        vec2 xy = gl_PointCoord.xy - vec2(0.5);
        float r = length(xy); if (r > 0.5) discard;
        gl_FragColor = vec4(vColor, exp(-r * 7.0) * vAlpha);
      }
    `,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
  });

  const points = new THREE.Points(sparkleGeometry, sparkleMaterial);
  scene.add(points);

  // GSAP Interactive
  const state = { blueBoost: 0, redBoost: 0 };
  const qBlueB = gsap.quickTo(state, 'blueBoost', { duration: 0.4, ease: 'power2.out' });
  const qRedB = gsap.quickTo(state, 'redBoost', { duration: 0.4, ease: 'power2.out' });
  const qBlueI = gsap.quickTo(blueAuraMat.uniforms.uIntensity, 'value', { duration: 0.4, ease: 'power2.out' });
  const qRedI = gsap.quickTo(redAuraMat.uniforms.uIntensity, 'value', { duration: 0.4, ease: 'power2.out' });

  let qBgX, qBgY;
  const onMove = (e) => {
    const rect = heroSection.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;
    qBgX((relX - 0.5) * 10);
    qBgY((relY - 0.5) * 8);

    const bProx = Math.pow(Math.max(0, 1 - Math.hypot(relX - 0.16, (relY - 0.62) * 0.85) / 0.45), 1.5);
    const rProx = Math.pow(Math.max(0, 1 - Math.hypot(relX - 0.84, (relY - 0.62) * 0.85) / 0.45), 1.5);

    qBlueB(bProx); qRedB(rProx);
    qBlueI(0.6 + bProx * 0.3); qRedI(0.6 + rProx * 0.3);
  };
  const onLeave = () => {
    qBgX(0); qBgY(0); qBlueB(0); qRedB(0);
    qBlueI(0.6); qRedI(0.6);
  };

  if (heroBg) {
    qBgX = gsap.quickTo(heroBg, 'x', { duration: 0.6, ease: 'power2.out' });
    qBgY = gsap.quickTo(heroBg, 'y', { duration: 0.6, ease: 'power2.out' });
    gsap.set(heroBg, { scale: 1.03 });
    heroSection.addEventListener('mousemove', onMove);
    heroSection.addEventListener('mouseleave', onLeave);
  }

  const clock = new THREE.Clock();
  const tick = () => {
    const time = clock.getElapsedTime();
    blueAuraMat.uniforms.uTime.value = time;
    redAuraMat.uniforms.uTime.value = time;

    const pArr = sparkleGeometry.attributes.position.array;
    const aArr = sparkleGeometry.attributes.aAlpha.array;

    for (let i = 0; i < SPARKLE_COUNT; i++) {
      const data = sparkleData[i];
      const boost = (i < SPARKLE_COUNT / 2) ? state.blueBoost : state.redBoost;

      data.life += (1.0 + boost * 0.4);
      const ratio = data.life / data.maxLife;

      if (ratio >= 1.0 || pArr[i * 3 + 1] > worldDim.height * 0.45) {
        spawnSparkle(i, false);
        continue;
      }

      pArr[i * 3] += data.vx;
      pArr[i * 3 + 1] += data.vy * (1.0 + boost * 0.5);
      pArr[i * 3 + 2] += data.vz;

      aArr[i] = Math.sin(ratio * Math.PI) * (0.25 + boost * 0.25);
    }
    sparkleGeometry.attributes.position.needsUpdate = true;
    sparkleGeometry.attributes.aAlpha.needsUpdate = true;

    renderer.render(scene, camera);
  };
  gsap.ticker.add(tick);

  const onResize = () => {
    const w = heroSection.clientWidth, h = heroSection.clientHeight;
    camera.aspect = w / h; camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    worldDim = getWorldDimensions();
    positionAuraPlanes();
  };
  window.addEventListener('resize', onResize);

  return () => {
    gsap.ticker.remove(tick);
    window.removeEventListener('resize', onResize);
    heroSection.removeEventListener('mousemove', onMove);
    heroSection.removeEventListener('mouseleave', onLeave);
    auraGeo.dispose();
    blueAuraMat.dispose();
    redAuraMat.dispose();
    sparkleGeometry.dispose();
    sparkleMaterial.dispose();
    renderer.dispose();
  };
}

