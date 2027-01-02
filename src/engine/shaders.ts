/* One pass per layer: takes what is already painted, the new layer, and gives both together.
   Row 0 of every texture is the top of the document; only the last step to the screen turns it over.
   Colours travel multiplied by their transparency, so that a cut-out does not get a dark rim. */

export const VERTEX = `#version 300 es
in vec2 aCorner;
out vec2 vAt;
uniform bool uTurn;
void main() {
  vAt = aCorner * 0.5 + 0.5;
  gl_Position = vec4(aCorner.x, uTurn ? -aCorner.y : aCorner.y, 0.0, 1.0);
}`

const SHARED = `
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
vec3 bare(vec4 c) { return c.a > 0.0 ? min(c.rgb / c.a, 1.0) : vec3(0.0); }
`

/** The cell through which a layer is seen, when it is not seen whole. */
const CELL = `
uniform int uCorners;     // How many corners the cell has through which the layer is seen. None: all of it is
uniform vec2 uCellAt[8];  // Where they are, in heights of the page
uniform float uRound;
uniform float uAspect;
// How far a point is from the edge of the cell: less than nothing inside it
float cellEdge(vec2 p) {
  vec2 w = p - uCellAt[0];
  float d = dot(w, w), s = 1.0;
  for (int i = 0; i < uCorners; i++) {
    vec2 a = uCellAt[i], b = uCellAt[i == 0 ? uCorners - 1 : i - 1];
    vec2 e = b - a;
    w = p - a;
    vec2 q = w - e * clamp(dot(w, e) / max(dot(e, e), 1e-9), 0.0, 1.0);
    d = min(d, dot(q, q));
    bvec3 c = bvec3(p.y >= a.y, p.y < b.y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s = -s;
  }
  return s * sqrt(d) - uRound;
}
// How much of a point is inside it
float throughCell(vec2 oPage) {
  if (uCorners == 0) return 1.0;
  vec2 oReal = vec2(oPage.x * uAspect, oPage.y);
  return clamp(0.5 - cellEdge(oReal) / max(length(dFdx(oReal)), 1e-7), 0.0, 1.0);
}
`

export const LAYER = `#version 300 es
precision highp float;
precision highp int;
in vec2 vAt;
out vec4 oColor;
uniform sampler2D uBackdrop;
uniform sampler2D uLayer;
uniform sampler2D uMask;
uniform sampler2D uAround; // What surrounds each point: two numbers that give its light without its detail
uniform sampler2D uSoft;   // The same photo, out of focus
uniform sampler2D uCurve;
uniform vec4 uView;    // Piece of the document being drawn
uniform mat3 uInto;    // From the document to the layer
uniform vec4 uPart;    // Piece of the layer that the texture holds
uniform bool uAdjusts; // The layer has no picture: it changes what is under it
uniform bool uInverse;
uniform bool uOnPage;  // The mask belongs to the page and not to the layer
uniform float uOpacity;
uniform int uBlend;
uniform bool uDirect;  // It only covers what is under it: the chip puts it on top, without going over the whole page

uniform int uCover;       // 1: squares, 2: out of focus, 3: a colour
uniform vec2 uCell;       // Size of each square, in fractions of the page
uniform vec3 uCoverColour;

uniform bool uSilent;  // Nothing is asked for: the colour goes through untouched
uniform vec4 uLight;   // Light, middle, contrast, fade
uniform vec4 uLocal;   // Shadows, highlights, detail, glow
uniform vec4 uChroma;  // Saturation, vibrance, black and white, whether there is a curve
uniform vec3 uWhite;   // What each colour is multiplied by, for the temperature
uniform vec3 uMix;     // How much each colour counts in black and white
uniform vec3 uLow, uHigh;
uniform vec4 uFine;    // Sharpen, grain, split, vignette
uniform vec4 uLevels;  // Black, white, middle and how much of them
uniform vec3 uCast;
uniform vec2 uStep;    // A step of sharpening, in the layer
uniform vec2 uGrid;    // How many grains fit
uniform bool uHasBands;
uniform vec3 uBands[8];
${SHARED}${CELL}
vec4 source(vec2 oOff) {
  if (uAdjusts) return texture(uBackdrop, vAt + oOff / uView.zw);
  return vec4(0.0);
}
float chance(uvec2 p) {
  p = p * uvec2(1597334673u, 3812015801u);
  uint n = (p.x ^ p.y) * 1597334673u;
  return float(n ^ (n >> 16)) / 4294967295.0;
}
float grainAt(vec2 p) {
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  uvec2 i = uvec2(ivec2(floor(p)) + 4096);
  return mix(mix(chance(i), chance(i + uvec2(1u, 0u)), f.x), mix(chance(i + uvec2(0u, 1u)), chance(i + uvec2(1u, 1u)), f.x), f.y) - 0.5;
}
vec3 hueToColour(float h) { return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
vec3 toHsv(vec3 c) {
  vec4 p = c.g < c.b ? vec4(c.bg, -1.0, 2.0 / 3.0) : vec4(c.gb, 0.0, -1.0 / 3.0);
  vec4 q = c.r < p.x ? vec4(p.xyw, c.r) : vec4(c.r, p.yzx);
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-6)), d / (q.x + 1e-6), q.x);
}
// Keeps a colour inside what can be shown without changing which colour it is
vec3 inside(vec3 c) {
  float y = clamp(dot(c, LUMA), 0.0, 1.0);
  float fHigh = max(max(c.r, c.g), c.b), fLow = min(min(c.r, c.g), c.b);
  if (fHigh > 1.0) c = mix(vec3(y), c, (1.0 - y) / max(fHigh - y, 1e-4));
  if (fLow < 0.0) c = mix(vec3(y), c, y / max(y - fLow, 1e-4));
  return c;
}
float bend(float x, float k) {
  float g = 1.0 + k;
  return x < 0.5 ? 0.5 * pow(2.0 * x, g) : 1.0 - 0.5 * pow(2.0 - 2.0 * x, g);
}
const float CENTRES[9] = float[9](0.0, 0.0833, 0.1667, 0.3333, 0.5, 0.625, 0.7639, 0.875, 1.0);

vec3 adjust(vec3 c, vec3 oCold, vec3 oWarm, float fAround, vec2 at, vec2 oPixel) {
  float y0 = dot(c, LUMA);
  if (uFine.z != 0.0) { c.r = oWarm.r; c.b = oCold.b; }
  if (uFine.x != 0.0) {
    // What stands out from its neighbours stands out more. Under a threshold it is noise and is left alone
    float d = y0 - fAround;
    c += clamp(sign(d) * max(0.0, abs(d) - 0.006) * uFine.x * 2.6, -0.16, 0.16);
  }
  c = clamp(c, 0.0, 1.0);

  // Light by areas: dark and light zones move as a whole, so that what is in them keeps its relief
  if (uLocal.x != 0.0 || uLocal.y != 0.0 || uLocal.z != 0.0) {
    float y = dot(c, LUMA);
    vec2 ab = texture(uAround, at).rg;
    float fZone = clamp(ab.x * y0 + ab.y, 0.0, 1.0);
    float fNew = fZone;
    // Almost black has hardly any picture in it, only noise: it is lifted less
    fNew += (pow(fZone, exp2(-1.07 * uLocal.x)) - fZone) * (1.0 - smoothstep(0.0, 0.78, fZone)) * (0.3 + 0.7 * smoothstep(0.0, 0.14, fZone));
    fNew -= (pow(1.0 - fZone, exp2(1.07 * uLocal.y)) - (1.0 - fZone)) * smoothstep(0.22, 1.0, fZone);
    float fDetail = (y - fZone) * (1.0 + uLocal.z);
    // Relief grows freely in the middle and holds back near black and white
    float fRoom = mix(1.0, 4.0 * fNew * (1.0 - fNew), 0.45 * clamp(uLocal.z, 0.0, 1.0));
    float y2 = clamp(fNew + mix(y - fZone, fDetail, fRoom), 0.0, 1.0);
    vec3 oScaled = c * (y2 + 0.004) / (y + 0.004);
    c = inside(mix(oScaled, c + (y2 - y), y2 > y ? 0.5 : 0.25));
  }

  if (uLevels.w > 0.0) {
    vec3 f = clamp((c * mix(vec3(1.0), uCast, uLevels.w) - uLevels.x * uLevels.w) / (mix(1.0, uLevels.y, uLevels.w) - uLevels.x * uLevels.w), 0.0, 1.0);
    c = pow(f, vec3(mix(1.0, uLevels.z, uLevels.w)));
  }

  // Light as the sensor gets it: with more of it, the brightest slows down before it burns
  vec3 l = pow(c, vec3(2.2)) * uWhite * uLight.x;
  if (uLight.x > 1.0) {
    float w = pow(uLight.x, 1.35);
    vec3 oEach = l * (1.0 + l / w) / (1.0 + l);
    float m = max(max(l.r, l.g), l.b);
    l = mix(l * (1.0 + m / w) / (1.0 + m), oEach, 0.45);
  }
  c = pow(max(l, 0.0), vec3(1.0 / 2.2));
  c = mix(min(c, 1.0), inside(c), 0.6);

  if (uLight.y != 1.0) {
    float y = clamp(dot(c, LUMA), 1e-4, 1.0);
    c = mix(inside(c * pow(y, uLight.y) / y), pow(c, vec3(uLight.y)), 0.4);
  }
  if (uLight.z > 0.0) {
    float y = clamp(dot(c, LUMA), 1e-4, 1.0);
    vec3 oEach = vec3(bend(c.r, uLight.z), bend(c.g, uLight.z), bend(c.b, uLight.z));
    c = mix(inside(c * bend(y, uLight.z) / y), oEach, 0.55);
  } else if (uLight.z < 0.0) c = mix(c, vec3(0.5), -uLight.z * 0.55);
  if (uChroma.w > 0.5) {
    vec3 oAt = (c * 255.0 + 0.5) / 256.0;
    c = vec3(texture(uCurve, vec2(oAt.r, 0.5)).r, texture(uCurve, vec2(oAt.g, 0.5)).g, texture(uCurve, vec2(oAt.b, 0.5)).b);
  }

  if (uHasBands) {
    vec3 h = toHsv(c);
    vec3 b = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float fFrom = i == 0 ? CENTRES[7] - 1.0 : CENTRES[i - 1];
      float x = i == 0 && h.x > 0.5 ? h.x - 1.0 : h.x;
      float w = x < CENTRES[i] ? smoothstep(fFrom, CENTRES[i], x) : 1.0 - smoothstep(CENTRES[i], CENTRES[i + 1], x);
      b += uBands[i] * w;
    }
    // In what has hardly any colour, its family says nothing
    float fSure = smoothstep(0.03, 0.2, h.y);
    float y = dot(c, LUMA);
    vec3 oTurned = mix(vec3(1.0), hueToColour(fract(h.x + b.x * 0.085 * fSure)), h.y) * h.z;
    oTurned += y - dot(oTurned, LUMA);
    c = inside(y + (oTurned - y) * max(0.0, 1.0 + b.y * fSure));
    c = inside(c * (1.0 + b.z * fSure * 0.75 * h.y));
  }
  if (uChroma.x != 0.0 || uChroma.y != 0.0) {
    float y = dot(c, LUMA);
    float fHigh = max(max(c.r, c.g), c.b), fSat = fHigh > 0.0 ? 1.0 - min(min(c.r, c.g), c.b) / fHigh : 0.0;
    // Intensity goes to the colours that lack it, and lightly on skin
    float fSkin = smoothstep(0.0, 0.05, c.r - c.g) * smoothstep(-0.02, 0.05, c.g - c.b) * smoothstep(0.75, 0.45, fSat);
    float fMore = uChroma.x + uChroma.y * (uChroma.y > 0.0 ? (1.0 - fSat) * (1.15 - 0.72 * fSkin) : 0.8 - 0.3 * fSat);
    c = inside(y + (c - y) * max(0.0, 1.0 + fMore));
  }

  if (uLocal.w > 0.0) {
    vec3 oSoft = bare(texture(uSoft, at)) * uWhite;
    c = mix(c, 1.0 - (1.0 - c) * (1.0 - oSoft * 0.72), uLocal.w * 0.78);
    c = mix(c, oSoft, uLocal.w * 0.12);
  }
  if (uChroma.z > 0.0) c = mix(c, vec3(clamp(dot(c, uMix), 0.0, 1.0)), uChroma.z);
  float y = dot(c, LUMA);
  c += uLow * (1.0 - y) * (1.0 - y) + uHigh * y * y;
  c = mix(c, c * 0.72 + 0.19, uLight.w);

  float fEdge = smoothstep(0.38, 1.02, length(at - 0.5) * 1.4142);
  c = uFine.w < 0.0 ? c * (1.0 + uFine.w * 0.9 * fEdge) : mix(c, vec3(1.0), uFine.w * 0.9 * fEdge);
  if (uFine.y > 0.0) {
    float fGrain = grainAt(at * uGrid) * 0.68 + grainAt(at * uGrid * 0.53 + 17.0) * 0.42;
    // Seen from afar, many grains fall on each point and they even out
    fGrain /= max(1.0, max(oPixel.x * uGrid.x, oPixel.y * uGrid.y));
    c += fGrain * uFine.y * 0.42 * (0.35 + 0.65 * (1.0 - abs(2.0 * clamp(y, 0.0, 1.0) - 1.0)));
  }
  // A whisper of noise, less than can be seen, so that a sky does not come out in steps
  c += (chance(uvec2(gl_FragCoord.xy)) - 0.5) / 255.0;
  return clamp(c, 0.0, 1.0);
}

float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
vec3 setLum(vec3 c, float fLum) {
  c += fLum - lum(c);
  float fLow = min(min(c.r, c.g), c.b), fHigh = max(max(c.r, c.g), c.b);
  if (fLow < 0.0) c = fLum + (c - fLum) * fLum / (fLum - fLow);
  if (fHigh > 1.0) c = fLum + (c - fLum) * (1.0 - fLum) / (fHigh - fLum);
  return c;
}
vec3 hardLight(vec3 b, vec3 l) { return mix(2.0 * b * l, 1.0 - 2.0 * (1.0 - b) * (1.0 - l), step(0.5, l)); }
float dodge(float b, float l) { return b <= 0.0 ? 0.0 : l >= 1.0 ? 1.0 : min(1.0, b / (1.0 - l)); }
float burn(float b, float l) { return b >= 1.0 ? 1.0 : l <= 0.0 ? 0.0 : 1.0 - min(1.0, (1.0 - b) / l); }
float soft(float b, float l) {
  if (l <= 0.5) return b - (1.0 - 2.0 * l) * b * (1.0 - b);
  float d = b <= 0.25 ? ((16.0 * b - 12.0) * b + 4.0) * b : sqrt(b);
  return b + (2.0 * l - 1.0) * (d - b);
}
vec3 blend(vec3 b, vec3 l) {
  if (uBlend == 1) return b * l;
  if (uBlend == 2) return 1.0 - (1.0 - b) * (1.0 - l);
  if (uBlend == 3) return hardLight(l, b);
  if (uBlend == 4) return min(b, l);
  if (uBlend == 5) return max(b, l);
  if (uBlend == 6) return vec3(dodge(b.r, l.r), dodge(b.g, l.g), dodge(b.b, l.b));
  if (uBlend == 7) return vec3(burn(b.r, l.r), burn(b.g, l.g), burn(b.b, l.b));
  if (uBlend == 8) return hardLight(b, l);
  if (uBlend == 9) return vec3(soft(b.r, l.r), soft(b.g, l.g), soft(b.b, l.b));
  if (uBlend == 10) return abs(b - l);
  if (uBlend == 11) return setLum(l, lum(b));
  if (uBlend == 12) return setLum(b, lum(l));
  return l;
}
vec4 picture(vec2 at) {
  return uAdjusts ? texture(uBackdrop, vAt) : texture(uLayer, (at - uPart.xy) / uPart.zw);
}
vec4 near(vec2 at, vec2 oOff) { return uAdjusts ? source(oOff) : picture(at + oOff); }

void main() {
  vec4 oBack = uDirect ? vec4(0.0) : texture(uBackdrop, vAt);
  vec3 oFlat = uInto * vec3(uView.xy + vAt * uView.zw, 1.0);
  vec2 oIn = oFlat.xy / oFlat.z;
  // How many pixels away the nearest edge is: a turned layer gets a clean one
  vec2 oPixel = vec2(length(vec2(dFdx(oIn.x), dFdy(oIn.x))), length(vec2(dFdx(oIn.y), dFdy(oIn.y))));
  vec2 oAway = min(oIn, 1.0 - oIn) / max(oPixel, 1e-7);
  float fStrength = oFlat.z > 0.0 ? clamp(min(oAway.x, oAway.y) + 0.502, 0.0, 1.0) : 0.0;
  if (fStrength <= 0.0) { oColor = oBack; return; }
  vec2 oPage = uView.xy + vAt * uView.zw;
  fStrength *= throughCell(oPage);
  if (fStrength <= 0.0) { oColor = oBack; return; }
  float fMask = texture(uMask, uOnPage ? oPage : oIn).r;
  if (uCover == 1) {
    // Each square is covered whole or not at all, and it is if anything in it is
    vec2 oMiddle = (floor(oPage / uCell) + 0.5) * uCell;
    float fMost = texture(uMask, oMiddle).r;
    for (int i = 0; i < 8; i++) {
      float fTurn = float(i) * 0.7853982;
      fMost = max(fMost, texture(uMask, oMiddle + vec2(cos(fTurn), sin(fTurn)) * uCell * 0.45).r);
    }
    fMask = step(0.4, uInverse ? 1.0 - fMost : fMost);
    if (uInverse) fMask = 1.0 - fMask;
  }
  fStrength *= uOpacity * (uInverse ? 1.0 - fMask : fMask);

  vec4 oOwn = picture(oIn);
  vec3 oFace = bare(oOwn);
  if (!uSilent) {
    vec3 oWarm = oFace, oCold = oFace;
    float fAround = 0.0;
    if (uFine.z != 0.0) {
      // The glass of a lens bends each colour a little differently, and more the further from the centre
      vec2 oShift = (oIn - 0.5) * uFine.z * 0.012;
      vec4 oOne = near(oIn, oShift), oOther = near(oIn, -oShift);
      if (oOne.a > 0.5) oWarm = bare(oOne);
      if (oOther.a > 0.5) oCold = bare(oOther);
    }
    if (uFine.x != 0.0) {
      float fSum = 0.0, fOwn = dot(oFace, LUMA);
      for (int i = 0; i < 8; i++) {
        float fTurn = float(i) * 0.7853982;
        vec4 oTap = near(oIn, vec2(cos(fTurn), sin(fTurn)) * uStep);
        fSum += oTap.a > 0.5 ? dot(bare(oTap), LUMA) : fOwn;
      }
      fAround = (fSum / 8.0) * 0.85 + fOwn * 0.15;
    }
    oFace = adjust(oFace, oCold, oWarm, fAround, oIn, oPixel);
  }
  vec3 oUnder = bare(oBack);
  if (uCover > 0) {
    oFace = uCover == 3 ? uCoverColour : bare(texture(uSoft, uCover == 1 ? (floor(oPage / uCell) + 0.5) * uCell : oPage));
    // A colour also covers where there was nothing
    if (uCover == 3) { oColor = vec4(oBack.rgb * (1.0 - fStrength) + oFace * fStrength, oBack.a + fStrength * (1.0 - oBack.a)); return; }
  }
  if (uAdjusts) {
    oColor = vec4(mix(oUnder, blend(oUnder, oFace), fStrength) * oBack.a, oBack.a);
    return;
  }
  float fOver = oOwn.a * fStrength;
  if (uDirect) { oColor = vec4(oFace * fOver, fOver); return; }
  oFace = mix(oFace, blend(oUnder, oFace), oBack.a);
  oColor = vec4(oBack.rgb * (1.0 - fOver) + oFace * fOver, oBack.a + fOver * (1.0 - oBack.a));
}`

export const SHOW = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 oColor;
uniform sampler2D uLayer;
uniform sampler2D uMask;
uniform bool uScreen;   // On the screen of the editor, with everything that is not part of the picture
uniform bool uVeil;     // Tints what a mask hides
uniform bool uInverse;
uniform bool uOnPage;
uniform vec4 uView;
uniform mat3 uInto;
uniform float uSquare;  // Side of the squares behind what is see-through
uniform vec3 uStage;
${CELL}
void main() {
  oColor = texture(uLayer, vAt);
  if (!uScreen) return;
  vec2 oSpot = uView.xy + vAt * uView.zw;
  vec2 oAway = min(oSpot, 1.0 - oSpot) / max(vec2(abs(dFdx(oSpot.x)), abs(dFdy(oSpot.y))), 1e-7);
  float fInside = clamp(min(oAway.x, oAway.y) + 0.502, 0.0, 1.0);
  vec2 oSquare = floor(gl_FragCoord.xy / max(uSquare, 1.0));
  vec3 oBoard = uSquare > 0.5 ? vec3(mod(oSquare.x + oSquare.y, 2.0) < 1.0 ? 0.30 : 0.24) : uStage;
  vec3 c = oColor.rgb + oBoard * (1.0 - oColor.a);
  if (uVeil) {
    vec3 oFlat = uInto * vec3(oSpot, 1.0);
    vec2 oIn = uOnPage ? oSpot : oFlat.xy / oFlat.z;
    float fMask = texture(uMask, oIn).r;
    bool bIn = all(greaterThanEqual(oIn, vec2(0.0))) && all(lessThanEqual(oIn, vec2(1.0)));
    if (bIn) c = mix(c, vec3(1.0, 0.31, 0.66), 0.55 * throughCell(oSpot) * (uInverse ? fMask : 1.0 - fMask));
  }
  oColor = vec4(mix(uStage, c, fInside), 1.0);
}`

/** As it is. */
export const COPY = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 oColor;
uniform sampler2D uLayer;
void main() { oColor = texture(uLayer, vAt); }`

/** A frame of a video comes as the camera recorded it, often lying down. Here it stands up. */
export const STAND = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 oColor;
uniform sampler2D uLayer;
uniform int uQuarters;
uniform bool uFlip;
uniform vec4 uMove;     // Where each point comes from, when the frame is put in another place: its turn and size, and how far
uniform float uRatio;
void main() {
  vec2 q = (vAt - 0.5) * vec2(1.0, 1.0 / uRatio);
  q = vec2(uMove.x * q.x + uMove.y * q.y, uMove.x * q.y - uMove.y * q.x) + uMove.zw;
  q = clamp(q * vec2(1.0, uRatio) + 0.5, 0.0, 1.0);
  vec2 p = uFlip ? vec2(1.0 - q.x, q.y) : q;
  // Made smaller, it is taken from a copy a little finer than what would be enough: it stays sharp
  oColor = texture(uLayer, uQuarters == 1 ? vec2(p.y, 1.0 - p.x) : uQuarters == 2 ? 1.0 - p : uQuarters == 3 ? vec2(1.0 - p.y, p.x) : p, -0.5);
}`

/* What changes at every frame without anything moving is noise. Where a zone is as it was, most of what is seen is what there was;
   where it is not, each point is mixed with the ones beside it that look like it. */
export const CALM = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 oColor;
uniform sampler2D uLayer;
uniform sampler2D uPast;
uniform vec2 uStep;
uniform float uCalm;
uniform bool uFresh;
void main() {
  vec3 c = texture(uLayer, vAt).rgb;
  vec3 now = vec3(0.0), was = vec3(0.0), sum = c;
  float all = 1.0;
  float like = 0.02 + 0.1 * uCalm;
  for (int y = -2; y <= 2; y++)
    for (int x = -2; x <= 2; x++) {
      vec2 at = vAt + uStep * vec2(x, y);
      vec3 n = texture(uLayer, at).rgb;
      now += n;
      was += texture(uPast, at).rgb;
      vec3 d = n - c;
      float w = (x == 0 && y == 0) ? 0.0 : exp(-dot(d, d) / (2.0 * like * like) - float(x * x + y * y) / 5.0);
      sum += n * w;
      all += w;
    }
  vec3 apart = abs(now - was) / 25.0;
  float moved = smoothstep(0.012 + 0.014 * uCalm, 0.03 + 0.04 * uCalm, max(apart.r, max(apart.g, apart.b)));
  float keep = uFresh ? 0.0 : (1.0 - moved) * (0.55 + 0.37 * uCalm);
  vec3 even = mix(c, sum / all, uCalm * (1.0 - 0.7 * keep));
  oColor = vec4(mix(even, texture(uPast, vAt).rgb, keep), 1.0);
}`

/* Only what has been followed is left. Its shape comes much smaller than the frame: each point takes it from the ones around it that are
   of its own colour, and so the edge goes along the edge of the thing. */
export const CUT = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 oColor;
uniform sampler2D uLayer;
uniform sampler2D uShape;
uniform vec4 uMove;
uniform float uRatio;
const float FAR = 1.0 / 128.0;
void main() {
  vec3 c = texture(uLayer, vAt).rgb;
  vec2 q = (vAt - 0.5) * vec2(1.0, 1.0 / uRatio);
  q = vec2(uMove.x * q.x + uMove.y * q.y, uMove.x * q.y - uMove.y * q.x) + uMove.zw;
  vec2 at = q * vec2(1.0, uRatio) + 0.5;
  float large = dot(uMove.xy, uMove.xy);
  float sum = 0.0, all = 0.0;
  for (int y = -3; y <= 3; y++)
    for (int x = -3; x <= 3; x++) {
      vec2 away = vec2(x, y) * FAR * 0.8;
      vec2 wide = away * vec2(1.0, 1.0 / uRatio);
      // The same point, as it is seen
      vec2 seen = vec2(uMove.x * wide.x - uMove.y * wide.y, uMove.y * wide.x + uMove.x * wide.y) / large;
      vec3 d = texture(uLayer, vAt + seen * vec2(1.0, uRatio)).rgb - c;
      float w = exp(-dot(d, d) / 0.02 - float(x * x + y * y) / 7.0);
      sum += texture(uShape, at + away).r * w;
      all += w;
    }
  float a = smoothstep(0.42, 0.76, sum / all);
  oColor = vec4(c * a, a);
}`

// ---- What surrounds each point -------------------------------------------------------------------
/* A guided filter: it tells the light of each zone from the detail in it without spilling over the edges,
   which is what leaves bright rims around things in cheap adjustments. It is worked out on a small copy. */

export const MEASURE = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 oColor;
uniform sampler2D uLayer;
${SHARED}
void main() {
  vec4 c = texture(uLayer, vAt);
  float y = c.a > 0.02 ? dot(bare(c), LUMA) : 0.5;
  oColor = vec4(y, y * y, 0.0, 1.0);
}`
export const BLUR = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 oColor;
uniform sampler2D uLayer;
uniform vec2 uStep;
void main() {
  vec4 oSum = vec4(0.0);
  float fAll = 0.0;
  for (int i = -10; i <= 10; i++) {
    float w = exp(-float(i * i) / 42.0);
    oSum += texture(uLayer, vAt + uStep * float(i)) * w;
    fAll += w;
  }
  oColor = oSum / fAll;
}`
export const SPLIT = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 oColor;
uniform sampler2D uLayer;
void main() {
  vec2 m = texture(uLayer, vAt).rg;
  float fSpread = max(0.0, m.g - m.r * m.r);
  float a = fSpread / (fSpread + 0.008);
  oColor = vec4(a, m.r * (1.0 - a), 0.0, 1.0);
}`
