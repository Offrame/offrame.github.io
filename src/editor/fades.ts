/** Colours that go well from one to the other. */
export const FADES = [['#ffd166', '#ef476f'], ['#ff4fa8', '#7b5cff'], ['#7ef0ff', '#3d6bff'], ['#fff1b8', '#d9a441', '#8a5a16'], ['#f5f7fa', '#8d99ae'], ['#b8ff6b', '#12a37f'], ['#ff8a3d', '#c01048'], ['#ffffff', '#ffb3d9'], ['#232526', '#8e9eab']]
export const cssOf = (aColours: string[], iAngle = 90): string => `linear-gradient(${iAngle + 90}deg, ${aColours.join(', ')})`
