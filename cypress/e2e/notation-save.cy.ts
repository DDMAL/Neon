/**
 * Switching the notation type rewrites the MEI and marks the page unsaved.
 * Save must then write the converted MEI to the Neon database.
 *
 * The check reads what Save actually stored, not what the editor shows: the
 * editor remembers the chosen notation type (LocalSettings) and converts the
 * MEI again on open, so a reopened page can look converted even when the
 * database still holds the old encoding.
 */
import { clearNeonDb, readMei } from '../support/neon-mei';

interface Sample {
  manifest: string;
  /** The page's annotation id in the sample manifest. */
  annotation: string;
}

const SQUARE: Sample = {
  manifest: 'test',
  annotation: 'urn:uuid:fb71e86d-380c-465f-9271-78e82173eb0a',
};
const HUFNAGEL: Sample = {
  manifest: 'St_Gall_022r_one_staff',
  annotation: '9CDE968C-4BFB-4D7A-BECA-A737149B8277',
};

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * The annotation document as Neon's PouchDB ("Neon", IndexedDB adapter)
 * stores it: the document's metadata points at the sequence entry holding
 * its current revision.
 */
async function storedAnnotation(id: string): Promise<{ body: string }> {
  const db = await request(window.indexedDB.open('_pouch_Neon'));
  try {
    const tx = db.transaction(['document-store', 'by-sequence'], 'readonly');
    const meta = await request(tx.objectStore('document-store').get(id));
    expect(meta, `annotation ${id} in the Neon database`).to.not.equal(
      undefined,
    );
    return await request(tx.objectStore('by-sequence').get(meta.seq));
  } finally {
    db.close();
  }
}

/** staffDef@notationtype of the MEI the database holds for `sample`. */
function storedNotationType(sample: Sample): Cypress.Chainable<string> {
  return cy
    .then(() => storedAnnotation(sample.annotation))
    .then((doc) => {
      // Saved pages are data URIs; a page never saved still points at the
      // sample file it was loaded from.
      const body = doc.body;
      const prefix = 'data:application/mei+xml;base64,';
      return body.startsWith(prefix)
        ? atob(body.slice(prefix.length))
        : fetch(new URL(body, `${Cypress.config('baseUrl')}/`)).then(
          (response) => response.text(),
        );
    })
    .then((mei: string) =>
      new DOMParser()
        .parseFromString(mei, 'text/xml')
        .querySelector('staffDef')
        .getAttribute('notationtype'),
    );
}

function open(sample: Sample): void {
  cy.visitEditor(`/editor.html?manifest=${sample.manifest}`);
  // A Hufnagel page renders a second time, once its font is loaded. Wait until
  // the SVG has stayed the same for a while, or `switchTo` takes that render
  // for the one it is waiting for.
  let svg: Element;
  let since: number;
  cy.document().should((doc) => {
    const current = doc.querySelector('svg.neon-container.active-page');
    if (current !== svg) {
      svg = current;
      since = Date.now();
    }
    expect(Date.now() - since, 'ms without a render').to.be.greaterThan(1000);
  });
}

function switchTo(type: 'square' | 'hufnagel'): void {
  // The switch converts the MEI, loads the new font and then re-renders the
  // page, replacing the whole SVG. Save only once that has happened, as a
  // user would: the re-render reloads the page, which is what lost the
  // unsaved state.
  cy.get('svg.neon-container.active-page').invoke(
    'attr',
    'data-before-switch',
    'true',
  );
  cy.get('#notation-type-button').click();
  cy.get(`#notation-type-${type}`).click();
  cy.get('svg.neon-container[data-before-switch]', { timeout: 15000 }).should(
    'not.exist',
  );
  cy.get('svg.neon-container.active-page').should('exist');
  readMei().should((doc) => {
    expect(
      doc.querySelector('staffDef').getAttribute('notationtype'),
    ).to.equal(`neume.${type}`);
  });
}

function save(): void {
  cy.get('#save').click({ force: true });
  cy.contains('Saved', { timeout: 15000 }).should('exist');
}

describe('Save after a notation type change', () => {
  beforeEach(() => {
    clearNeonDb();
    cy.clearLocalStorage();
  });
  after(() => clearNeonDb(true));

  it('Square -> Hufnagel is written to the database', () => {
    open(SQUARE);
    storedNotationType(SQUARE).should('equal', 'neume');

    switchTo('hufnagel');
    save();
    storedNotationType(SQUARE).should('equal', 'neume.hufnagel');

    open(SQUARE);
    storedNotationType(SQUARE).should('equal', 'neume.hufnagel');
    cy.get('#notation-type-label').should('contain', 'Hufnagel');
  });

  it('Hufnagel -> Square is written to the database', () => {
    open(HUFNAGEL);
    storedNotationType(HUFNAGEL).should('equal', 'neume.hufnagel');

    switchTo('square');
    save();
    storedNotationType(HUFNAGEL).should('equal', 'neume.square');

    open(HUFNAGEL);
    storedNotationType(HUFNAGEL).should('equal', 'neume.square');
    cy.get('#notation-type-label').should('contain', 'Square');
  });
});
