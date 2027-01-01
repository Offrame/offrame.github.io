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

export const LAYER = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 oColor;
uniform sampler2D uBackdrop;
uniform sampler2D uLayer;
uniform sampler2D uMask;
uniform vec4 uView;   // Piece of the document being drawn
uniform mat3 uInto;   // From the document to the layer
uniform vec4 uPart;   // Piece of the layer that the texture holds
uniform bool uAdjusts; // The layer has no picture: it changes what is under it
uniform bool uInverse;
uniform float uOpacity;
uniform int uBlend;
uniform float uGain, uContrast, uLift, uSaturation, uWarmth, uFade, uVignette;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 adjust(vec3 c, vec2 at) {
  c = pow(max(c, 0.0), vec3(2.2)) * uGain;
  c = pow(c, vec3(1.0 / 2.2));
  float fLight = dot(c, LUMA);
  c += uLift * (1.0 - smoothstep(0.0, 0.6, fLight)) * fLight;
  c = (c - 0.5) * uContrast + 0.5;
  c = mix(vec3(dot(c, LUMA)), c, uSaturation);
  c *= vec3(1.0 + uWarmth, 1.0, 1.0 - uWarmth);
  c = c * (1.0 - uFade) + uFade * 0.45;
  float fEdge = smoothstep(0.35, 0.85, distance(at, vec2(0.5)));
  c = uVignette > 0.0 ? c * (1.0 - uVignette * fEdge) : mix(c, vec3(1.0), -uVignette * fEdge);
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
vec3 bare(vec4 c) { return c.a > 0.0 ? min(c.rgb / c.a, 1.0) : vec3(0.0); }

void main() {
  vec4 oBack = texture(uBackdrop, vAt);
  vec2 oIn = (uInto * vec3(uView.xy + vAt * uView.zw, 1.0)).xy;
  // How many pixels away the nearest edge is: a turned layer gets a clean one
  vec2 oPixel = vec2(length(vec2(dFdx(oIn.x), dFdy(oIn.x))), length(vec2(dFdx(oIn.y), dFdy(oIn.y))));
  vec2 oAway = min(oIn, 1.0 - oIn) / max(oPixel, 1e-7);
  float fStrength = clamp(min(oAway.x, oAway.y) + 0.502, 0.0, 1.0);
  if (fStrength <= 0.0) { oColor = oBack; return; }
  float fMask = texture(uMask, oIn).r;
  fStrength *= uOpacity * (uInverse ? 1.0 - fMask : fMask);
  vec3 oUnder = bare(oBack);
  if (uAdjusts) {
    oColor = vec4(mix(oUnder, blend(oUnder, adjust(oUnder, oIn)), fStrength) * oBack.a, oBack.a);
    return;
  }
  vec4 oLayer = texture(uLayer, (oIn - uPart.xy) / uPart.zw);
  vec3 oFace = adjust(bare(oLayer), oIn);
  float fOver = oLayer.a * fStrength;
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
uniform vec4 uView;
uniform mat3 uInto;
uniform float uSquare;  // Side of the squares behind what is see-through
uniform vec3 uStage;

void main() {
  oColor = texture(uLayer, vAt);
  if (!uScreen) return;
  vec2 oSpot = uView.xy + vAt * uView.zw;
  vec2 oAway = min(oSpot, 1.0 - oSpot) / max(vec2(abs(dFdx(oSpot.x)), abs(dFdy(oSpot.y))), 1e-7);
  float fInside = clamp(min(oAway.x, oAway.y) + 0.502, 0.0, 1.0);
  vec2 oSquare = floor(gl_FragCoord.xy / uSquare);
  vec3 oBoard = vec3(mod(oSquare.x + oSquare.y, 2.0) < 1.0 ? 0.30 : 0.24);
  vec3 c = oColor.rgb + oBoard * (1.0 - oColor.a);
  if (uVeil) {
    vec2 oIn = (uInto * vec3(oSpot, 1.0)).xy;
    float fMask = texture(uMask, oIn).r;
    bool bIn = all(greaterThanEqual(oIn, vec2(0.0))) && all(lessThanEqual(oIn, vec2(1.0)));
    if (bIn) c = mix(c, vec3(1.0, 0.31, 0.66), 0.55 * (uInverse ? fMask : 1.0 - fMask));
  }
  oColor = vec4(mix(uStage, c, fInside), 1.0);
}`
