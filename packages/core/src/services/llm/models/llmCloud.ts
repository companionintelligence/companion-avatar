/**
 * Cloud/Remote LLM Implementation
 *
 * This module provides remote LLM processing for services like OpenAI, Anthropic, etc.
 * Supports both standard chat completions and Flowise integration.
 */

import { askToSend, ConsentDeclinedError, consentApplies, serverDestination } from '../../consent/remoteConsent'
import { linkSignals, readLatestInterrupt } from '../llmInterrupt'
import type { LLMParams, LLMResult } from '../llmTypes'

function defaultProcessThinkBlocks(input: string) {
  const thinkBlocks: string[] = []

  const cleanedResponse = input.replace(/<think>(.*?)<\/think>/gs, (_, content) => {
    thinkBlocks.push(content.trim())
    return ''
  })

  return { cleanedResponse, thinkBlocks }
}

export async function llmCloud(params: LLMParams): Promise<LLMResult> {
  const {
    userMessage,
    interrupt,
    messages,
    llmUrl,
    llmModel = 'gpt-3.5-turbo',
    llmAuth,
    isFlowise = false,
    latestInterrupt,
    signal,
    responseCallback,
    updateMessages,
    processThinkBlocks = defaultProcessThinkBlocks,
    statusCallback
  } = params

  // Re-read on every guard so a newer user turn cancels this stream mid-flight.
  const latest = () => readLatestInterrupt(latestInterrupt)

  if (!llmUrl) {
    return { success: false, error: new Error('LLM URL is required') }
  }

  // In the apps nothing is sent to this server until the person has allowed it (remoteConsent.ts).
  if (consentApplies() && !(await askToSend(llmUrl, 'chat', signal))) {
    if (signal?.aborted) return { success: false, error: new Error('interrupted') }
    return { success: false, error: new ConsentDeclinedError(serverDestination(llmUrl)?.name ?? llmUrl) }
  }

  const allMessages = [...messages, { role: 'user' as const, content: userMessage }]

  const body = JSON.stringify({
    model: llmModel,
    messages: isFlowise ? undefined : allMessages.map((msg) => ({ role: msg.role, content: msg.content })),
    ...(isFlowise && { question: userMessage })
  })

  // A barge-in has to cancel the request itself, not just ignore the answer.
  // Without this the provider keeps generating (and billing) a reply nobody will
  // hear, and the connection stays open behind the turn the user actually wants.
  const controller = new AbortController()
  const cancelIfSuperseded = () => {
    if (latest() > interrupt) {
      controller.abort()
      return true
    }
    return false
  }
  const supersededPoll = setInterval(cancelIfSuperseded, 120)

  const props: RequestInit = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(llmAuth && { Authorization: `Bearer ${llmAuth}` })
    },
    body,
    signal: linkSignals(controller.signal, signal),
    ...(consentApplies() && { redirect: 'error' as const })
  }

  try {
    const response = await fetch(llmUrl, props)

    if (!response.ok) {
      console.error('LLM: reasoning error', response)
      return { success: false, error: new Error(`HTTP ${response.status}: ${response.statusText}`) }
    }

    if (cancelIfSuperseded()) {
      console.log('LLM: Cloud request outdated, stopping')
      return { success: false, error: new Error('Request outdated') }
    }

    const rcounter = 1000
    let bcounter = 0
    const json = await response.json()
    if (signal?.aborted) return { success: false, error: new Error('interrupted') }

    let sentence: string | null = null
    if (json.choices) {
      sentence = json.choices[0].message.content
    } else if (json.text) {
      sentence = json.text
    }

    if (sentence && sentence.length) {
      const { cleanedResponse, thinkBlocks } = processThinkBlocks(sentence)

      if (thinkBlocks.length && statusCallback) {
        statusCallback({
          color: 'ready',
          text: thinkBlocks.join(' ')
        })
      }

      if (!cleanedResponse || !cleanedResponse.length) {
        return { success: true, fullResponse: '', thinkBlocks }
      }

      updateMessages?.(userMessage, cleanedResponse)

      // A breath goes up to the next mark. The last one is final, so there must be words in it. A lookbehind would say
      // that too, but it throws before iOS 16.4 and the app supports 15.
      const fragments = cleanedResponse.trimEnd().match(/[^.,!?]*[.,!?]|[^.,!?]+$/g) ?? []
      fragments.forEach((breath, index) => {
        if (responseCallback && breath.trim()) {
          responseCallback({
            text: breath,
            breath,
            ready: true,
            final: index === fragments.length - 1,
            interrupt,
            rcounter,
            bcounter
          })
          bcounter++
        }
      })

      return { success: true, fullResponse: cleanedResponse, thinkBlocks }
    }

    return { success: true, fullResponse: '' }
  } catch (err) {
    if (signal?.aborted) return { success: false, error: new Error('interrupted') }
    console.error('LLM: reasoning catch error - bad remote url?', err)
    return { success: false, error: err as Error }
  } finally {
    clearInterval(supersededPoll)
  }
}
