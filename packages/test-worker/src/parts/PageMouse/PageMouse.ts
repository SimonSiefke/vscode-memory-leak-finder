import * as Assert from '../Assert/Assert.ts'
import * as EvaluateInUtilityContext from '../EvaluateInUtilityContext/EvaluateInUtilityContext.ts'

export const mockPointerEvents = async (rpc, utilityContext) => {
  Assert.object(rpc)
  await EvaluateInUtilityContext.evaluateInUtilityContext(
    {
      arguments: [],
      awaitPromise: true,
      functionDeclaration: `() => {
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
}`,
    },
    {
      rpc,
      utilityContext,
    },
  )
}
export const down = async (rpc, utilityContext, { button = 'left' }: { button?: 'left' | 'right' } = {}) => {
  Assert.object(rpc)
  await EvaluateInUtilityContext.evaluateInUtilityContext(
    {
      arguments: [
        {
          value: button === 'right' ? 2 : 0,
        },
      ],
      awaitPromise: true,
      functionDeclaration: '(button) => test.mouseDown(button)',
    },
    {
      rpc,
      utilityContext,
    },
  )
}

export const move = async (rpc, utilityContext, x, y) => {
  Assert.object(rpc)
  Assert.number(x)
  Assert.number(y)
  await EvaluateInUtilityContext.evaluateInUtilityContext(
    {
      arguments: [
        {
          value: x,
        },
        {
          value: y,
        },
      ],
      awaitPromise: true,
      functionDeclaration: '(x,y) => test.mouseMove(x,y)',
    },
    {
      rpc,
      utilityContext,
    },
  )
}

export const up = async (rpc, utilityContext) => {
  Assert.object(rpc)
  await EvaluateInUtilityContext.evaluateInUtilityContext(
    {
      arguments: [],
      awaitPromise: true,
      functionDeclaration: '(locator, fnName, options) => test.mouseUp(locator, fnName, options)',
    },
    {
      rpc,
      utilityContext,
    },
  )
}
