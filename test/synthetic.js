// The wearer never speaks in these tests. No browser or host media is opened.
export const spoken = '请把周五的演示准备工作按优先级列成清单，包括展台设备、讲解顺序和备用方案。' +
  '上午先检查眼镜电量，再测试显示亮度和翻页速度。下午安排一次完整彩排，记录每个环节的用时。' +
  '最后请标出需要团队一起确认的事项，只在本次对话中回复。'
export const answer = '第一步，检查展台设备。第二步，确认讲解顺序。第三步，安排彩排并准备备用方案。'
export const previous = '**欢迎回来**。这里是周五演示的筹备记录。' +
  '第一项：准备眼镜和充电线，检查显示亮度。第二项：安排两次排练，分别测试室内和室外的效果。' +
  '第三项：准备简短的讲稿和演示结束后的问答。最后，在开场前再次核对时间。'

export class SyntheticSpeech {
  start() { this.onstart() }
  stop() { this.finish() }
  finish() {
    const result = Object.assign([{ transcript: this.transcript ?? spoken }], { isFinal: true })
    this.onresult({ resultIndex: 0, results: [result] })
    this.onend()
  }
  abort() {}
}
