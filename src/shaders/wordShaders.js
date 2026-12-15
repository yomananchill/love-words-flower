// Every sentence is one instanced quad. The vertex shader flies it along a curved path,
// lands it on its petal/leaf/stem guide, unfolds it about its hinge, bends it onto the
// surface, carries the head up the growing stem and lights it. Two passes share it:
//   SOLID — the sentences themselves (alpha-to-coverage glyphs)
//   GLOW — a faint additive trail on sentences while they travel

const vertex = /* glsl */ `
   attribute vec3 iPos0, iPos1, iTan0, iTan1, iNrm0, iNrm1, iHinge;
   attribute vec4 iUV, iShape, iFrom, iColor, iMeta;

     uniform float uTime, uGrow, uAssemble, uBudScale, uBloom, uLeaf, uLeafOpen, uSway;
     uniform vec3 uB0, uB1, uB2, uB3, uHeadBase;

     varying vec2 vUv;
     varying vec4 vRect;
     varying vec3 vColor;
     varying float vVis, vFly, vElec;
     varying vec3 vNeon;

     vec3 bez(float t) {
       float s = 1.0 - t;
       return s*s*s*uB0 + 3.0*s*s*t*uB1 + 3.0*s*t*t*uB2 + t*t*t*uB3;
     }
     mat3 rotZX(float az, float ax) {
       float cz = cos(az), sz = sin(az), cx = cos(ax), sx = sin(ax);
       return mat3(cz, sz, 0., -sz, cz, 0., 0., 0., 1.) * mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx);
     }

    void main() {
      float comp = iMeta.x;
      float seed = iColor.w;
      vUv = uv;
      vRect = iUV;
      vec2 p = position.xy;
      float len = iShape.x, h = iShape.y;

       // ---- where in its life is this sentence?
       float local, uo, raw, rate;
       if (comp < 0.5) {                    // stem: sentences arrive just behind the growing tip
         raw = (uGrow * 1.07 - iFrom.w) / 0.07; rate = 1.5;
         uo = 1.0;
       } else if (comp < 1.5) {             // leaves
         raw = (uLeaf - iFrom.w * 0.72) / 0.28; rate = 3.5;
         uo = smoothstep(0.0, 1.0, clamp((uLeafOpen - iMeta.y * 0.6) / 0.4, 0.0, 1.0));
       } else {                             // centre, petals, sepals
         raw = (uAssemble - iFrom.w * 0.94) / 0.06; rate = 1.8;
         uo = comp < 2.5 ? 1.0 : smoothstep(0.0, 1.0, clamp((uBloom - iMeta.y) / 0.26, 0.0, 1.0));
       }
       local = clamp(raw, 0.0, 1.0);
       // electric charge: full while a sentence flies in, then it cools down into the flower's colour
       vElec = raw < 1.0 ? 1.0 : exp(-(raw - 1.0) * rate);
       vNeon = comp < 1.5 ? vec3(0.18, 1.0, 0.42) : mix(vec3(1.0, 0.1, 0.5), vec3(1.0, 0.28, 0.78), seed);

       // ---- unfold: rotate about the petal/leaf hinge, preserving distance
       vec3 d0 = iPos0 - iHinge, d1 = iPos1 - iHinge;
       vec3 target = iHinge + normalize(mix(d0, d1, uo) + 1e-6) * mix(length(d0), length(d1), uo);
       vec3 T = normalize(mix(iTan0, iTan1, uo));
       vec3 N = normalize(mix(iNrm0, iNrm1, uo));
       N = normalize(N - dot(N, T) * T);

       // ---- the head rides the tip of the growing stem; the bud itself grows
       float scale = 1.0;
       if (comp > 1.5) {
         target = bez(uGrow) + uBudScale * (target - uHeadBase);
         scale = uBudScale;
       }

       // ---- gentle breathing sway about the base of the stem
       float sw = iMeta.z * uSway;
       mat3 R = rotZX(sw * 0.028 * sin(uTime * 0.5), sw * 0.02 * sin(uTime * 0.37 + 1.3));
       target = R * target; T = R * T; N = R * N;
       vec3 B = cross(N, T);

       len *= scale; h *= scale;
       vec3 surf = T * (p.x * len) + B * (p.y * h)
                 + N * (iShape.z * scale * 4.0 * p.x * p.x + iShape.w * scale * 4.0 * p.y * p.y);

       // ---- the journey: a curved path from the surrounding dark into place
       float e = 1.0 - pow(1.0 - local, 3.0);
       vec3 O = target + iFrom.xyz;
       if (O.y < 0.2) O.y = 0.2 + fract(seed * 13.0);
       vec3 swirl = vec3(sin(seed * 81.0), 0.4 + cos(seed * 37.0) * 0.5, cos(seed * 53.0)) * 0.9;
       vec3 C = mix(O, target, 0.45) + swirl + cross(normalize(target - O + 1e-5), vec3(0.0, 1.0, 0.0)) * 1.1;
       vec3 pos = (1.0 - e) * (1.0 - e) * O + 2.0 * (1.0 - e) * e * C + e * e * target;

        vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        float settle = smoothstep(0.55, 1.0, local);
        vec3 bill = (camRight * p.x * len + camUp * p.y * h) * mix(0.35, 1.0, e);
        vec3 wp = pos + mix(bill, surf, settle);

        vVis = smoothstep(0.02, 0.45, local);
        vFly = 1.0 - settle;

        // ---- light: soft pink key, champagne rim, low ambient
        vec3 V = normalize(cameraPosition - wp);
        vec3 L = normalize(vec3(0.45, 0.85, 0.55));
        float diff = abs(dot(N, L));
        float rim = pow(1.0 - abs(dot(N, V)), 3.0);
        vec3 base = iColor.rgb;
        vColor = base * (0.28 + 0.8 * diff) * vec3(1.0, 0.95, 0.97)
               + vec3(1.0, 0.86, 0.62) * rim * 0.12 * (0.3 + dot(base, vec3(0.33)));
        if (wp.y < 0.0) vVis = 0.0;

          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
  `

const fragHead = /* glsl */ `
    uniform sampler2D uMap;
    uniform vec2 uAtlasSize;
    varying vec2 vUv;
      varying vec4 vRect;
      varying vec3 vColor;
      varying float vVis, vFly, vElec;
      varying vec3 vNeon;
      vec2 atlasUv() {
        float x = gl_FrontFacing ? vUv.x : 1.0 - vUv.x;   // readable from behind as well
        return vec2(mix(vRect.x, vRect.z, x), mix(vRect.y, vRect.w, vUv.y));
      }
  `

export const solidVertex = vertex
export const solidFragment =
  fragHead +
  /* glsl */ `
    void main() {
      if (vVis < 0.002) discard;
      vec2 uv = atlasUv();
      float a = texture2D(uMap, uv).a;
          // keep thin strokes from vanishing in small mip levels
          vec2 dx = dFdx(uv * uAtlasSize), dy = dFdy(uv * uAtlasSize);
          float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
          a *= 1.0 + lod * 0.28;
          float th = mix(1.0, 0.42, vVis);
          float cov = smoothstep(th - 0.14, th + 0.14, a);
          if (cov < 0.01) discard;
          vec3 col = vColor * (1.0 + 0.45 * vFly) + vec3(1.0, 0.9, 0.75) * 0.1 * vFly;
          col = mix(col, vNeon * 1.45, vElec * 0.92);
          gl_FragColor = vec4(col, cov);
      }
  `

export const glowVertex = vertex
export const glowFragment =
  fragHead +
  /* glsl */ `
    void main() {
          float g = max(vFly * 0.35, vElec * 0.5);
          if (g < 0.01 || vVis < 0.01) discard;
          float halo = texture2D(uMap, atlasUv(), 2.5).a;
          gl_FragColor = vec4(mix(vColor, vNeon, vElec) * halo * g * vVis, 1.0);
      }
  `
