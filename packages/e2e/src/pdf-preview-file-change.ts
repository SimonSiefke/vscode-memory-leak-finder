import type { TestContext } from '../types.ts'

export const skip = 1

const fileName = 'document.pdf'
const statusBarItemId = 'vscode.pdf-preview.status.pdfPreview.page'

const createPdf = (pageCount: number): string => {
  const pages = Array.from({ length: pageCount }, (_, index) => index)
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pageCount} /Kids [${pages.map((index) => `${4 + index * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...pages.flatMap((index) => {
      const content = `BT /F1 24 Tf 72 700 Td (page ${index + 1} of ${pageCount}) Tj ET`
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`,
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      ]
    }),
  ]
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = []
  for (const [index, object] of objects.entries()) {
    offsets.push(pdf.length)
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
  }
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return pdf
}

export const setup = async ({ Editor, QuickPick, SideBar, StatusBar, Workspace }: TestContext): Promise<void> => {
  await Editor.closeAll()
  await Workspace.setFiles([
    {
      content: createPdf(1),
      name: fileName,
    },
  ])
  await SideBar.hide()
  await QuickPick.openFile(fileName)
  await StatusBar.item(statusBarItemId).shouldHaveText('Page 1 of 1', { timeout: 15_000 })
}

export const run = async ({ StatusBar, Workspace }: TestContext): Promise<void> => {
  // Another program writes the document again, so the open preview loads the new version.
  await Workspace.writeFile(fileName, createPdf(2))
  await StatusBar.item(statusBarItemId).shouldHaveText('Page 1 of 2', { timeout: 15_000 })
  await Workspace.writeFile(fileName, createPdf(1))
  await StatusBar.item(statusBarItemId).shouldHaveText('Page 1 of 1', { timeout: 15_000 })
}

export const teardown = async ({ Editor }: TestContext): Promise<void> => {
  await Editor.closeAll()
}
