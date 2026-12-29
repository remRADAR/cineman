import { describe, expect, it } from 'vitest'
import fixtures from '../../../shield/playback/fixtures/playback-events.json'
import { classifyPlaybackError, type PlaybackErrorInput, type PlaybackFailure } from './playbackRecovery'

type PlaybackFixture = {
  name: string
  input: PlaybackErrorInput
  expected: PlaybackFailure
}

describe('Shield playback fixtures', () => {
  for (const fixture of fixtures as PlaybackFixture[]) {
    it(`classifies ${fixture.name} with recovery metadata`, () => {
      expect(classifyPlaybackError(fixture.input)).toEqual(fixture.expected)
    })
  }
})
