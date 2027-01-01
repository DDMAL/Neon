import { VerovioMessage, VerovioResponse } from '../src/Types';
// CommonJS bundle without a default export
// eslint-disable-next-line @typescript-eslint/no-require-imports
const verovio = require('../assets/js/verovio-toolkit-wasm.js');

/**
 * One toolkit for the whole test file: the WASM module starts up
 * asynchronously and each toolkit takes a lot of memory. Every test loads its
 * own page into it. Same options as in src/workers/VerovioWorker.js.
 */
const sharedToolkit = new Promise<any>((resolve) => {
  verovio.module.onRuntimeInitialized = () => {
    const toolkit = new verovio.toolkit();
    toolkit.setOptions({
      inputFrom: 'mei',
      footer: 'none',
      header: 'none',
      pageMarginLeft: 0,
      pageMarginTop: 0,
      font: 'Bravura',
      useFacsimile: false,
      svgAdditionalAttribute: ['syllable@precedes', 'syllable@follows'],
    });
    resolve(toolkit);
  };
});

/**
 * Wrapper to be used during tests when Web Workers are not available.
 */
export default class VerovioWrapper {
  toolkit;
  private handlers = new Set<(evt: MessageEvent) => void>();

  /** Same contract as a worker's listeners: any number, removed by handler. */
  addEventListener (_type: string, handler: (evt: MessageEvent) => void): void {
    this.handlers.add(handler);
  }

  removeEventListener (_type: string, handler: (evt: MessageEvent) => void): void {
    this.handlers.delete(handler);
  }

  /**
   * Handle a message here and pass the response to the listeners.
   * @param {object} message
   */
  async postMessage (message: VerovioMessage): Promise<void> {
    this.toolkit = await sharedToolkit;
    const evt = { data: this.handleNeonEvent(message), target: this };
    Array.from(this.handlers).forEach((handler) =>
      handler(evt as unknown as MessageEvent),
    );
  }

  /**
   * Handler for the different messages that could be sent.
   * @param {object} data - The content of the message.
   * @returns {object}
   */
  handleNeonEvent (data: VerovioMessage): VerovioResponse {
    const result: VerovioResponse = {
      id: data.id
    };

    switch (data.action) {
      case 'renderData':
        result.svg = this.toolkit.renderData(data.mei, {});
        break;
      case 'getElementAttr':
        result.attributes = this.toolkit.getElementAttr(data.elementId);
        break;
      case 'edit':
        result.result = this.toolkit.edit(data.editorAction);
        break;
      case 'getMEI':
        result.mei = this.toolkit.getMEI({
          pageNo: 0,
          scoreBased: true
        });
        break;
      case 'editInfo':
        result.info = this.toolkit.editInfo();
        break;
      case 'renderToSVG':
        result.svg = this.toolkit.renderToSVG(1);
        break;
      default:
        break;
    }

    return result;
  }
}
