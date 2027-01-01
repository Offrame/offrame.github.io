/* Paints a text on a sheet, at whatever size is asked for. From the back to the front: what is behind it, its shadow,
   its glow, its volume, its outlines and its letters. The blur is ours: each browser understands its own differently,
   and then what is seen would not be what comes out. */

import { penOf } from '../engine/colour'
import { areReady, EM, measure, penFont, strokeOf } from './fonts'
import { layoutOf, type Layout, type Mark } from './layout'
import type { Backing, Fill, TextBody, TextStyle } from './style'

type Sheet = HTMLCanvasElement
type Pen = OffscreenCanvasRenderingContext2D
export type Filling = CanvasImageSource & { width: number; height: number }

const mLayouts = new WeakMap<TextBody, Layout>()
export function layoutFor(oBody: TextBody): Layout {
  const oKept = mLayouts.get(oBody)
  if (oKept) return oKept
  const oLayout = layoutOf(oBody, measure)
  if (areReady(oBody)) mLayouts.set(oBody, oLayout)
  return oLayout
}

// ---- How much room it needs --------------------------------------------------------------------

const wave = (iAngle: number, fFar: number): { x: number; y: number } => ({ x: Math.cos((iAngle * Math.PI) / 180) * fFar, y: Math.sin((iAngle * Math.PI) / 180) * fFar })
/** What each control is worth, in ems. */
const worth = {
  outline: (iWidth: number): number => iWidth / 100,
  far: (iFar: number): number => iFar * 0.006,
  blur: (iBlur: number): number => iBlur * 0.0028,
  glow: (iSize: number): number => iSize * 0.0045,
  room: (iRoom: number): number => iRoom * 0.008,
}
/** How far what is painted goes out of the frame of the text, sideways and up and down. */
export function marginOf(oBody: TextBody, oLayout: Layout): { x: number; y: number } {
  const { outlines: aOutlines, shadow: oShadow, depth: oDepth, glow: oGlow, backing: oBacking } = oBody.style
  const fEdge = aOutlines.reduce((fSum, { width: iWidth }) => fSum + worth.outline(iWidth), 0)
  const oFar = oDepth ? wave(oDepth.angle, worth.far(oDepth.far)) : { x: 0, y: 0 }
  const oCast = oShadow ? wave(oShadow.angle, worth.far(oShadow.far)) : { x: 0, y: 0 }
  const fSoft = oShadow ? worth.blur(oShadow.blur) * 2.7 : 0
  const fGlow = oGlow ? worth.glow(oGlow.size) * 2.7 : 0
  const fRoom = oBacking ? worth.room(oBacking.room) : 0
  const reach = (fInk: number, fDeep: number, fThrown: number): number => Math.max(fInk + fEdge + Math.max(Math.abs(fDeep), Math.abs(fDeep + fThrown) + fSoft, Math.abs(fThrown) + fSoft, Math.abs(fDeep) + fGlow), oBacking ? fRoom : 0) + 0.02
  return { x: reach(oLayout.over.x, oFar.x, oCast.x), y: reach(oLayout.over.y, oFar.y, oCast.y) }
}

// ---- Sheets to work on -------------------------------------------------------------------------

const mIdle = { plain: [] as Sheet[], lively: [] as Sheet[] }
const mLively = new WeakSet<Sheet>()
function borrow(iWide: number, iHigh: number, bLively: boolean): Sheet {
  const oSheet = mIdle[bLively ? 'lively' : 'plain'].pop() ?? document.createElement('canvas')
  if (bLively) mLively.add(oSheet)
  oSheet.width = iWide
  oSheet.height = iHigh
  return oSheet
}
/** Large ones are let go of: phones have very little memory for them. */
function giveBack(...aSheets: Sheet[]): void {
  for (const oSheet of aSheets) {
    if (oSheet.width * oSheet.height > 4e6) oSheet.width = oSheet.height = 1
    const aIdle = mIdle[mLively.has(oSheet) ? 'lively' : 'plain']
    if (aIdle.length < 6) aIdle.push(oSheet)
  }
}

// ---- Painting ----------------------------------------------------------------------------------

const MOST_SIDE = 8192
const MOST_PIXELS = 12e6
/** `iWide` is the width of the whole sheet, margins included. The height follows. */
export function paintText(oBody: TextBody, iWide: number, bLively: boolean, oFilling?: Filling, oInto: Sheet = document.createElement('canvas'), oLayout = layoutFor(oBody)): Sheet {
  const { style: oStyle } = oBody
  const oMargin = marginOf(oBody, oLayout)
  const fAcross = oLayout.wide + oMargin.x * 2
  const fDown = oLayout.high + oMargin.y * 2
  const fScale = Math.min(iWide / fAcross, MOST_SIDE / Math.max(fAcross, fDown), Math.sqrt(MOST_PIXELS / (fAcross * fDown)))
  const w = Math.max(1, Math.round(fAcross * fScale))
  const h = Math.max(1, Math.round(fDown * fScale))
  oInto.width = w
  oInto.height = h
  const oPen = penOf(oInto, bLively)
  /** From ems of the text to dots of the sheet. */
  const base = (oOn: Pen): void => oOn.setTransform(w / fAcross, 0, 0, h / fDown, (oMargin.x * w) / fAcross, (oMargin.y * h) / fDown)

  if (oStyle.backing) {
    base(oPen)
    paintBacking(oPen, oStyle.backing, oLayout)
    oPen.setTransform(1, 0, 0, 1, 0, 0)
  }
  const oFront = borrow(w, h, bLively)
  paintFront(oFront, bLively, fScale, base, oLayout, oStyle, oFilling)
  let oBodySheet = oFront
  if (oStyle.depth?.far) {
    oBodySheet = extrude(oFront, oStyle.depth.colour, wave(oStyle.depth.angle, worth.far(oStyle.depth.far) * fScale), bLively)
    penOf(oBodySheet, bLively).drawImage(oFront, 0, 0)
  }
  if (oStyle.shadow?.opacity) {
    const { colour: sColour, opacity: iOpacity, blur: iBlur, far: iFar, angle: iAngle } = oStyle.shadow
    const { x, y } = wave(iAngle, worth.far(iFar) * fScale)
    soften(oPen, oBodySheet, worth.blur(iBlur) * fScale, sColour, iOpacity / 100, 1, x, y)
  }
  if (oStyle.glow?.power) {
    const { colour: sColour, size: iSize, power: iPower } = oStyle.glow
    // A tube of light: a halo that reaches far and, next to it, one that is much stronger
    soften(oPen, oBodySheet, worth.glow(iSize) * fScale, sColour, 1, 0.5 + iPower / 50, 0, 0)
    soften(oPen, oBodySheet, worth.glow(iSize) * fScale * 0.28, sColour, 1, 0.4 + iPower / 80, 0, 0)
  }
  oPen.drawImage(oBodySheet, 0, 0)
  giveBack(...new Set([oFront, oBodySheet]))
  return oInto
}

const isSpace = ({ text: sText }: Mark): boolean => !sText.trim()
/** Stands at the beginning of a mark, with its letters in hand, and paints with the size that they have. */
function standAt(oPen: Pen, base: (oOn: Pen) => void, { x, y, turn: fTurn, letters: oLetters }: Mark, paint: (fSize: number) => void): void {
  base(oPen)
  oPen.translate(x, y)
  if (fTurn) oPen.rotate(fTurn)
  const fSize = oLetters.size / 100
  if (oLetters.slant) oPen.transform(1, 0, -Math.tan((oLetters.slant * Math.PI) / 180), 1, 0, 0)
  oPen.scale(fSize / EM, fSize / EM)
  oPen.font = penFont(oLetters.font, oLetters.weight)
  paint(fSize)
}
/** The lines under and across the letters, which are part of them for everything else. */
function bars({ wide: fWide, letters: { under: bUnder, struck: bStruck } }: Mark, fSize: number, each: (x: number, y: number, w: number, h: number) => void): void {
  const fLong = (fWide * EM) / fSize
  if (bUnder) each(-0.3, 0.1 * EM, fLong + 0.6, 0.065 * EM)
  if (bStruck) each(-0.3, -0.29 * EM, fLong + 0.6, 0.065 * EM)
}

function paintFront(oSheet: Sheet, bLively: boolean, fScale: number, base: (oOn: Pen) => void, oLayout: Layout, { outlines: aOutlines }: TextStyle, oFilling?: Filling): void {
  const oPen = penOf(oSheet, bLively)
  oPen.lineJoin = oPen.lineCap = 'round'
  const aMarks = oLayout.marks.filter((oMark) => !isSpace(oMark) || oMark.letters.under || oMark.letters.struck)
  const aWords = aMarks.filter((oMark) => !oMark.emoji)
  const aEmojis = aMarks.filter((oMark) => oMark.emoji)
  const letters = (oOn: Pen, oMark: Mark): void =>
    standAt(oOn, base, oMark, (fSize) => {
      const { extra: fExtra } = strokeOf(oMark.letters.font, oMark.letters.weight)
      oOn.fillText(oMark.text, 0, 0)
      if (fExtra) {
        oOn.lineWidth = fExtra * 2 * EM
        oOn.strokeText(oMark.text, 0, 0)
      }
      bars(oMark, fSize, (x, y, w, h) => oOn.fillRect(x, y, w, h))
    })

  // From the one outside in, each covering what the one before it has too much of
  let fOut = aOutlines.reduce((fSum, { width: iWidth }) => fSum + worth.outline(iWidth), 0)
  for (const { colour: sColour, width: iWidth } of [...aOutlines].reverse()) {
    oPen.strokeStyle = oPen.fillStyle = sColour
    for (const oMark of aWords)
      standAt(oPen, base, oMark, (fSize) => {
        oPen.lineWidth = ((fOut / fSize) * 2 + strokeOf(oMark.letters.font, oMark.letters.weight).extra * 2) * EM
        oPen.strokeText(oMark.text, 0, 0)
        bars(oMark, fSize, (x, y, w, h) => {
          oPen.lineWidth = (fOut / fSize) * 2 * EM
          oPen.strokeRect(x, y, w, h)
        })
      })
    if (aEmojis.length && fOut) ring(oPen, aEmojis, letters, sColour, fOut * fScale, bLively)
    fOut -= worth.outline(iWidth)
  }

  // And the letters, each group with its own paint
  const mFills = new Map<string, { fill: Fill; marks: Mark[] }>()
  for (const oMark of aWords) {
    const sName = JSON.stringify(oMark.letters.fill)
    const oGroup = mFills.get(sName) ?? { fill: oMark.letters.fill, marks: [] }
    oGroup.marks.push(oMark)
    mFills.set(sName, oGroup)
  }
  for (const { fill: oFill, marks: aGroup } of mFills.values()) {
    if (oFill.kind === 'colour' || oFill.kind === 'none') {
      oPen.globalCompositeOperation = oFill.kind === 'none' ? 'destination-out' : 'source-over'
      oPen.fillStyle = oPen.strokeStyle = oFill.kind === 'none' ? '#000' : oFill.colour
      for (const oMark of aGroup) letters(oPen, oMark)
      oPen.globalCompositeOperation = 'source-over'
      continue
    }
    const oOther = borrow(oSheet.width, oSheet.height, bLively)
    const oOtherPen = penOf(oOther, bLively)
    oOtherPen.lineJoin = 'round'
    for (const oMark of aGroup) letters(oOtherPen, oMark)
    oOtherPen.globalCompositeOperation = 'source-in'
    base(oOtherPen)
    pour(oOtherPen, oFill, oLayout, oFilling)
    oPen.setTransform(1, 0, 0, 1, 0, 0)
    oPen.drawImage(oOther, 0, 0)
    oOtherPen.globalCompositeOperation = 'source-over'
    giveBack(oOther)
  }
  for (const oMark of aEmojis) {
    oPen.fillStyle = '#000'
    letters(oPen, oMark)
  }
  oPen.setTransform(1, 0, 0, 1, 0, 0)
}
/** An emoji has no line to go over: its outline is its own shape, moved a little to each side. */
function ring(oPen: Pen, aEmojis: Mark[], letters: (oOn: Pen, oMark: Mark) => void, sColour: string, fFar: number, bLively: boolean): void {
  const oShape = borrow(oPen.canvas.width, oPen.canvas.height, bLively)
  const oShapePen = penOf(oShape, bLively)
  for (const oMark of aEmojis) letters(oShapePen, oMark)
  oShapePen.setTransform(1, 0, 0, 1, 0, 0)
  const oTinted = tinted(oShape, sColour, bLively)
  oPen.setTransform(1, 0, 0, 1, 0, 0)
  const iTurns = Math.min(48, 12 + Math.ceil(fFar))
  for (let i = 0; i < iTurns; i++) oPen.drawImage(oTinted, Math.cos((i / iTurns) * Math.PI * 2) * fFar, Math.sin((i / iTurns) * Math.PI * 2) * fFar)
  giveBack(oShape, oTinted)
}
function pour(oPen: Pen, oFill: Fill, { wide: fWide, high: fHigh }: Layout, oFilling?: Filling): void {
  const fFar = fWide + fHigh + 4
  if (oFill.kind === 'blend') {
    const fTurn = (oFill.angle * Math.PI) / 180
    const fHalf = (Math.abs(Math.cos(fTurn)) * fWide + Math.abs(Math.sin(fTurn)) * fHigh) / 2
    const oFade = oPen.createLinearGradient(fWide / 2 - Math.cos(fTurn) * fHalf, fHigh / 2 - Math.sin(fTurn) * fHalf, fWide / 2 + Math.cos(fTurn) * fHalf, fHigh / 2 + Math.sin(fTurn) * fHalf)
    oFill.colours.forEach((sColour, i) => oFade.addColorStop(i / Math.max(1, oFill.colours.length - 1), sColour))
    oPen.fillStyle = oFade
    oPen.fillRect(-fFar, -fFar, fFar * 3, fFar * 3)
  } else if (oFill.kind === 'picture' && oFilling) {
    // It covers the letters and what sticks out of them
    const fRoom = 0.25
    const fAcross = fWide + fRoom * 2
    const fDown = fHigh + fRoom * 2
    const fScale = Math.max(fAcross / oFilling.width, fDown / oFilling.height) * (oFill.zoom / 100)
    oPen.drawImage(oFilling, fWide / 2 - (oFilling.width * fScale) / 2, fHigh / 2 - (oFilling.height * fScale) / 2, oFilling.width * fScale, oFilling.height * fScale)
  } else {
    oPen.fillStyle = '#9a9a9a'
    oPen.fillRect(-fFar, -fFar, fFar * 3, fFar * 3)
  }
}

// ---- What is behind it -------------------------------------------------------------------------

function paintBacking(oPen: Pen, { shape: sShape, colour: sColour, opacity: iOpacity, room: iRoom, round: iRound }: Backing, { rows: aRows, arc: oArc, wide: fWide, high: fHigh }: Layout): void {
  const fRoom = worth.room(iRoom)
  oPen.globalAlpha = iOpacity / 100
  oPen.fillStyle = oPen.strokeStyle = sColour
  if (oArc && sShape === 'lines') {
    for (const { x, y: fRound, wide: fLong, up: fUp, down: fDown } of aRows) {
      if (!fLong) continue
      const fOuter = fRound + (oArc.side > 0 ? fUp : fDown) + fRoom * 0.75
      const fInner = Math.max(0, fRound - (oArc.side > 0 ? fDown : fUp) - fRoom * 0.75)
      const fMiddle = oArc.side > 0 ? -Math.PI / 2 : Math.PI / 2
      oPen.beginPath()
      oPen.lineWidth = fOuter - fInner
      // Rounded ends stick out of the line by half of its height
      oPen.lineCap = iRound > 40 ? 'round' : 'butt'
      const fEnd = iRound > 40 ? Math.max(0, fRoom - (fOuter - fInner) / 2 + 0.1) : fRoom
      const fFrom = (x - fEnd) / fRound
      const fTo = (x + fLong + fEnd) / fRound
      oPen.arc(oArc.x, oArc.y, (fOuter + fInner) / 2, fMiddle + Math.max(-Math.PI, fFrom), fMiddle + Math.min(Math.PI, fTo))
      oPen.stroke()
    }
  } else {
    const aBoxes = sShape === 'block' || oArc ? [{ left: -fRoom, right: fWide + fRoom, top: -fRoom, bottom: fHigh + fRoom }] : aRows.filter(({ wide: fLong }) => fLong).map(({ x, y, wide: fLong, up: fUp, down: fDown }) => ({ left: x - fRoom, right: x + fLong + fRoom, top: y - fUp - fRoom * 0.75, bottom: y + fDown + fRoom * 0.55 }))
    for (const aGroup of together(aBoxes)) fillRounded(oPen, outlineOf(aGroup), (iRound / 100) * (sShape === 'block' ? Math.min(fWide, fHigh) / 2 + fRoom : Math.min(...aGroup.map(({ top: fTop, bottom: fBottom }) => fBottom - fTop)) / 2))
  }
  oPen.globalAlpha = 1
}
interface Edges {
  left: number
  right: number
  top: number
  bottom: number
}
/** Lines that touch are one shape, and those that end almost in the same place end in the same one. */
function together(aBoxes: Edges[]): Edges[][] {
  const aGroups: Edges[][] = []
  for (const oBox of aBoxes.map((oOne) => ({ ...oOne }))) {
    const oLast = aGroups.at(-1)?.at(-1)
    if (oLast && oBox.top - oLast.bottom < 0.12) {
      oLast.bottom = oBox.top = (oLast.bottom + oBox.top) / 2
      aGroups.at(-1)!.push(oBox)
    } else aGroups.push([oBox])
  }
  const NEAR = 0.3
  for (const aGroup of aGroups)
    for (let iRound = 0; iRound < aGroup.length; iRound++)
      for (let i = 1; i < aGroup.length; i++) {
        const [oOne, oOther] = [aGroup[i - 1], aGroup[i]]
        if (Math.abs(oOne.left - oOther.left) < NEAR) oOne.left = oOther.left = Math.min(oOne.left, oOther.left)
        if (Math.abs(oOne.right - oOther.right) < NEAR) oOne.right = oOther.right = Math.max(oOne.right, oOther.right)
      }
  return aGroups
}
function outlineOf(aBoxes: Edges[]): { x: number; y: number }[] {
  const aRight = aBoxes.flatMap(({ right: x, top: fTop, bottom: fBottom }) => [{ x, y: fTop }, { x, y: fBottom }])
  const aLeft = aBoxes.flatMap(({ left: x, top: fTop, bottom: fBottom }) => [{ x, y: fTop }, { x, y: fBottom }]).reverse()
  const aAll = [...aRight, ...aLeft]
  // Two corners in a straight line are none
  return aAll.filter((oSpot, i) => {
    const oBefore = aAll[(i + aAll.length - 1) % aAll.length]
    const oAfter = aAll[(i + 1) % aAll.length]
    return !(Math.abs(oBefore.x - oSpot.x) < 1e-6 && Math.abs(oAfter.x - oSpot.x) < 1e-6) && !(Math.abs(oBefore.y - oSpot.y) < 1e-6 && Math.abs(oAfter.y - oSpot.y) < 1e-6)
  })
}
/** Rounds every corner, those that go in as well as those that go out, as far as its sides let it. */
function fillRounded(oPen: Pen, aSpots: { x: number; y: number }[], fRound: number): void {
  const far = (oOne: { x: number; y: number }, oOther: { x: number; y: number }): number => Math.hypot(oOne.x - oOther.x, oOne.y - oOther.y)
  oPen.beginPath()
  aSpots.forEach((oSpot, i) => {
    const oBefore = aSpots[(i + aSpots.length - 1) % aSpots.length]
    const oAfter = aSpots[(i + 1) % aSpots.length]
    const fReal = Math.min(fRound, far(oSpot, oBefore) / 2, far(oSpot, oAfter) / 2)
    if (!i) oPen.moveTo((oSpot.x + oBefore.x) / 2, (oSpot.y + oBefore.y) / 2)
    oPen.arcTo(oSpot.x, oSpot.y, oAfter.x, oAfter.y, fReal)
  })
  oPen.closePath()
  oPen.fill()
}

// ---- Effects -----------------------------------------------------------------------------------

/** The shape of a sheet in a single colour. */
function tinted(oFrom: Sheet, sColour: string, bLively: boolean): Sheet {
  const oSheet = borrow(oFrom.width, oFrom.height, bLively)
  const oPen = penOf(oSheet, bLively)
  oPen.drawImage(oFrom, 0, 0)
  oPen.globalCompositeOperation = 'source-in'
  oPen.fillStyle = sColour
  oPen.fillRect(0, 0, oSheet.width, oSheet.height)
  oPen.globalCompositeOperation = 'source-over'
  return oSheet
}
/** Drags a shape along. Each step doubles how far it has gone, so that a long way takes as few as a short one. */
function extrude(oFrom: Sheet, sColour: string, oFar: { x: number; y: number }, bLively: boolean): Sheet {
  let oNow = tinted(oFrom, sColour, bLively)
  const iSteps = Math.ceil(Math.hypot(oFar.x, oFar.y))
  if (!iSteps) return oNow
  const oStep = { x: oFar.x / iSteps, y: oFar.y / iSteps }
  for (let iDone = 0; iDone < iSteps; ) {
    const iNext = Math.min(iDone + 1, iSteps - iDone)
    const oOther = borrow(oFrom.width, oFrom.height, bLively)
    const oPen = penOf(oOther, bLively)
    oPen.drawImage(oNow, 0, 0)
    oPen.drawImage(oNow, Math.round(oStep.x * iNext), Math.round(oStep.y * iNext))
    giveBack(oNow)
    oNow = oOther
    iDone += iNext
  }
  return oNow
}

/** Paints the blurred shape of a sheet. It is worked out in small, which for something blurred is the same. */
function soften(oPen: Pen, oFrom: Sheet, fBlur: number, sColour: string, fOpacity: number, fGain: number, fX: number, fY: number): void {
  const fShrink = Math.max(1, fBlur / 1.7)
  const w = Math.max(1, Math.ceil(oFrom.width / fShrink))
  const h = Math.max(1, Math.ceil(oFrom.height / fShrink))
  const oSmall = shrunk(oFrom, w, h)
  const oSmallPen = oSmall.getContext('2d', { willReadFrequently: true })!
  const oPixels = oSmallPen.getImageData(0, 0, w, h)
  const aAlpha = new Float32Array(w * h)
  for (let i = 0; i < aAlpha.length; i++) aAlpha[i] = oPixels.data[i * 4 + 3]
  if (fBlur > 0.3) blur(aAlpha, w, h, fBlur / fShrink)
  const [iRed, iGreen, iBlue] = [1, 3, 5].map((i) => parseInt(sColour.slice(i, i + 2), 16))
  for (let i = 0; i < aAlpha.length; i++) {
    oPixels.data[i * 4] = iRed
    oPixels.data[i * 4 + 1] = iGreen
    oPixels.data[i * 4 + 2] = iBlue
    // Turning it up does not cut it off: it gets closer and closer to full
    oPixels.data[i * 4 + 3] = fGain === 1 ? aAlpha[i] + 0.5 : 255 * (1 - Math.exp((-aAlpha[i] / 255) * fGain)) + 0.5
  }
  oSmallPen.putImageData(oPixels, 0, 0)
  oPen.save()
  oPen.globalAlpha = fOpacity
  oPen.imageSmoothingQuality = 'high'
  oPen.drawImage(oSmall, fX, fY, oFrom.width, oFrom.height)
  oPen.restore()
}
/** A sheet that is read from all the time works better if it is always the same one. */
let oReader: Sheet | undefined
function shrunk(oFrom: Sheet, w: number, h: number): Sheet {
  oReader ??= document.createElement('canvas')
  let oNow = oFrom
  const aUsed: Sheet[] = []
  // By halves: to do it in one go is to leave out most of the points
  while (oNow.width > w * 2.2) {
    const oHalf = borrow(Math.ceil(oNow.width / 2), Math.ceil(oNow.height / 2), false)
    oHalf.getContext('2d')!.drawImage(oNow, 0, 0, oHalf.width, oHalf.height)
    aUsed.push(oHalf)
    oNow = oHalf
  }
  oReader.width = w
  oReader.height = h
  oReader.getContext('2d', { willReadFrequently: true })!.drawImage(oNow, 0, 0, w, h)
  giveBack(...aUsed)
  return oReader
}
/** Three averages in a row are, to the eye, a true blur. */
function blur(aValues: Float32Array, w: number, h: number, fBlur: number): void {
  const fIdeal = Math.sqrt((12 * fBlur * fBlur) / 3 + 1)
  const iLow = Math.floor(fIdeal) - (Math.floor(fIdeal) % 2 ? 0 : 1)
  const iFew = Math.round((12 * fBlur * fBlur - 3 * iLow * iLow - 12 * iLow - 9) / (-4 * iLow - 4))
  const aOther = new Float32Array(Math.max(w, h))
  for (let iPass = 0; iPass < 3; iPass++) {
    const iReach = ((iPass < iFew ? iLow : iLow + 2) - 1) / 2
    for (let y = 0; y < h; y++) average(aValues, aOther, y * w, 1, w, iReach)
    for (let x = 0; x < w; x++) average(aValues, aOther, x, w, h, iReach)
  }
}
function average(aValues: Float32Array, aOther: Float32Array, iStart: number, iStep: number, iCount: number, iReach: number): void {
  let fSum = 0
  const at = (i: number): number => (i < 0 || i >= iCount ? 0 : aValues[iStart + i * iStep])
  for (let i = -iReach; i <= iReach; i++) fSum += at(i)
  for (let i = 0; i < iCount; i++) {
    aOther[i] = fSum / (iReach * 2 + 1)
    fSum += at(i + iReach + 1) - at(i - iReach)
  }
  for (let i = 0; i < iCount; i++) aValues[iStart + i * iStep] = aOther[i]
}
