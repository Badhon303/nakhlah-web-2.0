export const getRandomElements = (arr: any[], count: number) => {
  // 1. Create a copy of the array to avoid modifying the original
  const shuffled = [...arr]
  let i = arr.length
  let temp, randIndex

  // 2. While there remain elements to shuffle...
  while (i !== 0) {
    // Pick a remaining element...
    randIndex = Math.floor(Math.random() * i)
    i--

    // And swap it with the current element.
    temp = shuffled[i]
    shuffled[i] = shuffled[randIndex]
    shuffled[randIndex] = temp
  }

  // 3. Return the first 'count' elements
  return shuffled.slice(0, count)
}
