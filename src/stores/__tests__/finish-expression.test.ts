import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '../app-store'
import type { RecordInput } from '../conversation-store'

const { getState } = useAppStore
const candidates = ['我不要水。', '不要给我水。']

describe('完成表达', () => {
  beforeEach(() => {
    useAppStore.setState(useAppStore.getInitialState())
    for (const label of ['不要', '水']) {
      getState().addPictogram({
        id: label, labels: { zh: [label], en: [] }, imageUrl: '', categoryId: 'home',
        synonyms: [], disambiguationHints: {}, usageCount: 0,
      })
    }
    getState().setCandidates(candidates)
  })

  it.each([
    ['QuotaExceededError', 'quota'],
    ['SchemaError', 'schema'],
    ['UnknownError', 'failed'],
  ])('%s 后保留图序和候选句，重试成功才清空', async (name, status) => {
    const { finishExpression, selectedPictograms } = getState()
    const record = vi.fn<(input: RecordInput) => Promise<void>>()
      .mockRejectedValueOnce(new DOMException('内部错误', name))
      .mockResolvedValueOnce(undefined)

    await finishExpression(1, record)
    expect(getState()).toMatchObject({
      selectedPictograms, candidateSentences: candidates, showCandidatePanel: true,
      expressionSave: { failures: 1, status },
    })

    const retry = finishExpression(1, record)
    void finishExpression(1, record)
    expect(record).toHaveBeenCalledTimes(2)
    expect(getState()).toMatchObject({
      selectedPictograms, candidateSentences: candidates, showCandidatePanel: true,
      expressionSave: { status: 'saving' },
    })
    await retry
    expect(record.mock.calls[1]).toEqual(record.mock.calls[0])
    expect(record).toHaveBeenLastCalledWith({
      id: expect.any(String), direction: 'express', pictogramIds: ['不要', '水'],
      pictogramLabels: ['不要', '水'], candidateSentences: candidates, selectedSentence: candidates[1],
    })
    expect(getState()).toMatchObject({
      selectedPictograms: [], candidateSentences: [], showCandidatePanel: false, expressionSave: null,
    })
  })

  it('连续失败可以改选，保存当前句而非原句', async () => {
    const record = vi.fn<(input: RecordInput) => Promise<void>>().mockRejectedValue(new Error())
    const { finishExpression } = getState()
    await finishExpression(0, record)
    await finishExpression(0, record)
    await finishExpression(1, record)
    expect(getState().expressionSave?.failures).toBe(3)
    expect(record.mock.calls[2][0].id).not.toBe(record.mock.calls[0][0].id)
    expect(record.mock.calls[2][0].selectedSentence).toBe(candidates[1])
  })

  it('上一轮迟到的写入结果不能清空新表达', async () => {
    const saving = getState().finishExpression(0, async () => {})
    getState().removePictogram(0)
    getState().setCandidates(['水。'])
    await saving
    expect(getState().selectedPictograms.map((p) => p.id)).toEqual(['水'])
    expect(getState().candidateSentences).toEqual(['水。'])
    expect(getState().showCandidatePanel).toBe(true)
  })
})
