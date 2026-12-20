class CaptionAudioProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new Int16Array(1600)
    this.length = 0
    this.sum = 0
    this.samples = 0
    this.phase = 0
  }

  process(inputs) {
    const audio = inputs[0][0]
    if (!audio) return true
    for (const sample of audio) {
      this.sum += sample
      this.samples++
      this.phase += 16000
      if (this.phase < sampleRate) continue

      const value = Math.max(-1, Math.min(1, this.sum / this.samples))
      this.buffer[this.length++] = Math.round(value * (value < 0 ? 32768 : 32767))
      this.phase -= sampleRate
      this.sum = 0
      this.samples = 0
      if (this.length === this.buffer.length) {
        this.port.postMessage(this.buffer.buffer, [this.buffer.buffer])
        this.buffer = new Int16Array(1600)
        this.length = 0
      }
    }
    return true
  }
}

registerProcessor('caption-audio', CaptionAudioProcessor)
