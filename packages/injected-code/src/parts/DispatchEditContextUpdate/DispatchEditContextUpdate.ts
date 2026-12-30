export const dispatchEditContextUpdate = (element: any, newValue: any) => {
  // @ts-expect-error
  if (element && element.editContext && typeof TextUpdateEvent !== 'undefined') {
    element.editContext.dispatchEvent(
      // @ts-expect-error
      new TextUpdateEvent('textupdate', { selectionEnd: newValue.length, selectionStart: newValue.length, text: newValue }),
    )
  }
}
