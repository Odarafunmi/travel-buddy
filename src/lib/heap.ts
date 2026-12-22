/** A small binary heap that hands back the entry with the lowest cost first. */
export class MinHeap<T> {
  private items: { cost: number; value: T }[] = []

  get size() {
    return this.items.length
  }

  push(cost: number, value: T) {
    const a = this.items
    let i = a.push({ cost, value }) - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (a[parent].cost <= a[i].cost) break
      ;[a[parent], a[i]] = [a[i], a[parent]]
      i = parent
    }
  }

  pop(): { cost: number; value: T } | undefined {
    const a = this.items
    const top = a[0]
    const last = a.pop()
    if (a.length && last) {
      a[0] = last
      for (let i = 0; ; ) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < a.length && a[l].cost < a[m].cost) m = l
        if (r < a.length && a[r].cost < a[m].cost) m = r
        if (m === i) break
        ;[a[m], a[i]] = [a[i], a[m]]
        i = m
      }
    }
    return top
  }
}
