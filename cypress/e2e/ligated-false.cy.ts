/**
 * Square nc@ligated is a boolean, and Verovio writes ligated="false" - not
 * an absent attribute - when a ligature is untoggled. Both mean the nc's
 * stand on their own; only "true" connects them.
 * https://github.com/DDMAL/Neon/issues/1411
 *
 * Results are checked by nc xml:id, in the exported MEI and on the page.
 */
import { clearNeonDb, readMei } from '../support/neon-mei';

// The two-nc clivis (d3 -> c3) of an unlinked syllable in the Square sample,
// same pair as toggle-shortcut.cy.ts. Neither nc has @ligated to begin with.
const FIRST = 'm-a7f25736-be07-49de-8a59-88e2341f5fb3';
const SECOND = 'm-d8b82058-2d30-4679-8b22-658f937a9888';
const NEUME = 'm-354f1330-2a4b-45bc-8827-67691bd19d78';
// A one-nc neume a few syllables on; clicked to start from another selection.
const ELSEWHERE = 'm-1cfe1774-eddc-4afe-86c4-20840cce9a12';

/** Glyphs Neon draws for a connected pair (see Grouping.isConnected). */
const CONNECTOR_GLYPH = /E9B[456789ABC]/;

function ligatedOf(doc: Document, id: string): string | null {
  const nc = Array.from(doc.getElementsByTagName('nc')).find(
    (el) => el.getAttribute('xml:id') === id,
  );
  expect(nc, `nc ${id} in MEI`).to.not.equal(undefined);
  return nc.getAttribute('ligated');
}

function expectConnectorDrawn(drawn: boolean): void {
  cy.get(`#${FIRST} use, #${SECOND} use`).should(($uses) => {
    const hrefs = $uses.toArray().map((u) => u.getAttribute('xlink:href'));
    expect(
      hrefs.some((href) => CONNECTOR_GLYPH.test(href ?? '')),
      `connector glyph drawn (${hrefs.join(', ')})`,
    ).to.equal(drawn);
  });
}

function click(id: string): void {
  cy.get(`#${id} use`).first().click({ force: true });
}

/** Click `id` starting from an unrelated selection; assert only it is selected. */
function expectSelectsAlone(id: string, other: string): void {
  click(ELSEWHERE);
  cy.get(`#${ELSEWHERE}`).should('have.class', 'selected');
  click(id);
  cy.get(`#${id}`).should('have.class', 'selected');
  cy.get(`#${other}`).should('not.have.class', 'selected');
  cy.get('.nc.selected').should('have.length', 1);
}

/** Toggle the pair on, then off again; leaves ligated="false" on both. */
function connectThenUntoggle(): void {
  click(FIRST);
  cy.get(`#${FIRST}`).should('have.class', 'selected');
  cy.get(`#${SECOND} use`)
    .first()
    .click({ force: true, metaKey: true, ctrlKey: true });
  cy.get(`#${FIRST}`).should('have.class', 'selected');
  cy.get(`#${SECOND}`).should('have.class', 'selected');
  cy.get('#toggle-ligature').should('contain', 'Toggle').click();
  expectConnectorDrawn(true);
  readMei().then((doc) => {
    expect(ligatedOf(doc, FIRST), 'connected: first').to.equal('true');
    expect(ligatedOf(doc, SECOND), 'connected: second').to.equal('true');
  });

  // Clicking either half of a connected pair selects both.
  click(ELSEWHERE);
  cy.get(`#${ELSEWHERE}`).should('have.class', 'selected');
  click(FIRST);
  cy.get(`#${SECOND}`).should('have.class', 'selected');
  cy.get('#toggle-ligature').should('contain', 'Untoggle').click();
  expectConnectorDrawn(false);
  readMei().then((doc) => {
    // Verovio's own encoding is kept as is.
    expect(ligatedOf(doc, FIRST), 'untoggled: first').to.equal('false');
    expect(ligatedOf(doc, SECOND), 'untoggled: second').to.equal('false');
  });
}

/** The exported (sb-based) MEI, as text. */
function exportedMei(): Cypress.Chainable<string> {
  return readMei().then((doc) => new XMLSerializer().serializeToString(doc));
}

/**
 * Import `mei` as a new Square document through the dashboard and open it.
 * An exported MEI is sb-based, so opening it goes through convertToVerovio,
 * which checks every syllable for incomplete obliques.
 */
function importAndOpen(mei: string, name: string): void {
  cy.visit('/dashboard.html', {
    onBeforeLoad(win) {
      cy.stub(win, 'open').as('open');
    },
  });
  cy.contains('.document-entry', 'Samples', { timeout: 15000 }).should(
    'be.visible',
  );
  cy.get('#upload-new-doc-button').click();
  cy.readFile('cypress/fixtures/diva/tile.jpg', null).then((image) => {
    cy.get('#initial_upload_area').selectFile(
      [
        { contents: Cypress.Buffer.from(mei), fileName: `${name}.mei` },
        { contents: image, fileName: `${name}.jpg` },
      ],
      { action: 'drag-drop' },
    );
  });
  cy.get(`input[name="mei_radio_group"][value="${name}.mei"]`).check({
    force: true,
  });
  cy.get(`input[name="image_radio_group"][value="${name}.jpg"]`).check({
    force: true,
  });
  cy.get('#make_pair').click();
  cy.get('input[name="upload_notation_type"][value="square"]').check({
    force: true,
  });
  cy.get('#upload_button').click();
  cy.get('#info-badge', { timeout: 30000 }).should('contain', 'Uploaded files');
  cy.contains('.document-entry', name).dblclick();
  cy.get('@open').should('have.been.called');
  cy.get('@open').then((stub) => {
    const args = (stub as unknown as { args: unknown[][] }).args;
    cy.visitEditor('/' + String(args[0][0]).replace(/^\.\//, ''));
  });
  cy.clickAndExpectClass('#selByNc', 'is-active');
}

function hoverInfo(): Cypress.Chainable<JQuery<HTMLElement>> {
  cy.get(`#${NEUME}`).trigger('mouseover', { force: true });
  return cy.get('#element_info');
}

/**
 * Six nc's in one syllable, ligated in pairs, after the first pair was
 * untoggled:
 *
 *   before untoggling  [1 2] [3 4] [5 6]
 *   after              1 2  [3 4] [5 6]
 *   @ligated           false false true true true true
 *
 * Both complete pairs must be read as pairs; the nc after [3 4] is 5, the
 * first half of the next pair, not a lone half.
 */
const SIX_LIGATED = ['false', 'false', 'true', 'true', 'true', 'true'];
const SIX_IDS = [FIRST, SECOND, 3, 4, 5, 6].map((n) =>
  typeof n === 'string' ? n : `m-1411-six-nc${n}`,
);

/**
 * Replace the clivis' two nc's with the six above: d3 c3 repeated, each
 * repeat with its own zone a little further right. Returns the MEI as text.
 */
function sixNcMei(doc: Document): string {
  const byId = (id: string): Element =>
    Array.from(doc.getElementsByTagName('*')).find(
      (el) => el.getAttribute('xml:id') === id,
    );
  const pair = [byId(FIRST), byId(SECOND)];
  const neume = pair[0].parentElement;
  const zones = pair.map((nc) => byId(nc.getAttribute('facs').slice(1)));
  pair.forEach((nc) => nc.remove());

  SIX_IDS.forEach((id, i) => {
    const nc = pair[i % 2].cloneNode(true) as Element;
    nc.setAttribute('xml:id', id);
    nc.setAttribute('ligated', SIX_LIGATED[i]);
    if (i >= 2) {
      const zone = zones[i % 2].cloneNode(true) as Element;
      const zoneId = `m-1411-six-zone${i + 1}`;
      const shift = Math.floor(i / 2) * 50;
      zone.setAttribute('xml:id', zoneId);
      for (const attr of ['ulx', 'lrx']) {
        zone.setAttribute(attr, String(Number(zone.getAttribute(attr)) + shift));
      }
      zones[i % 2].parentElement.appendChild(zone);
      nc.setAttribute('facs', `#${zoneId}`);
    }
    neume.appendChild(nc);
  });
  return new XMLSerializer().serializeToString(doc);
}

function expectSixLigated(doc: Document, when: string): void {
  SIX_IDS.forEach((id, i) => {
    expect(ligatedOf(doc, id), `${when}: nc ${i + 1}`).to.equal(
      SIX_LIGATED[i],
    );
  });
}

/** Import the six-nc syllable as a new Square document (runs checkOblique). */
function importSixNc(name: string): void {
  readMei().then((doc) => importAndOpen(sixNcMei(doc), name));
  readMei().then((doc) => expectSixLigated(doc, 'imported'));
  // The connected pairs are drawn as ligatures, the untoggled one is not.
  cy.get(`#${SIX_IDS[0]} use, #${SIX_IDS[1]} use`).each(($use) => {
    expect($use.attr('xlink:href')).to.not.match(CONNECTOR_GLYPH);
  });
  cy.get(SIX_IDS.slice(2).map((id) => `#${id} use`).join(', ')).each(
    ($use) => {
      expect($use.attr('xlink:href')).to.match(CONNECTOR_GLYPH);
    },
  );
}

/**
 * Two neighbouring syllables, cleaned by Untoggle invalid oblique:
 *
 *   "he" neume   d3 c3 c3       @ligated false false true   (last one lone)
 *   "ru" neume   f3 e3          @ligated true true          (complete pair)
 *
 * Read as one row of nc's across the page, the lone "true" at the end of
 * "he" pairs with the first nc of "ru". Only that lone nc should be cleaned.
 */
const RU_FIRST = 'm-4110d61e-7ed6-480a-b11f-b8db8d564fc8';
const RU_SECOND = 'm-6730c975-dedc-4bb2-94d1-9f0670e1534a';
const HE_LONE = 'm-1411-he-nc3';

function twoSyllableMei(doc: Document): string {
  const byId = (id: string): Element =>
    Array.from(doc.getElementsByTagName('*')).find(
      (el) => el.getAttribute('xml:id') === id,
    );
  const second = byId(SECOND);
  const zone = byId(second.getAttribute('facs').slice(1));
  const newZone = zone.cloneNode(true) as Element;
  newZone.setAttribute('xml:id', 'm-1411-he-zone3');
  for (const attr of ['ulx', 'lrx']) {
    newZone.setAttribute(attr, String(Number(zone.getAttribute(attr)) + 25));
  }
  zone.parentElement.appendChild(newZone);
  const lone = second.cloneNode(true) as Element;
  lone.setAttribute('xml:id', HE_LONE);
  lone.setAttribute('facs', '#m-1411-he-zone3');
  second.parentElement.appendChild(lone);

  byId(FIRST).setAttribute('ligated', 'false');
  second.setAttribute('ligated', 'false');
  lone.setAttribute('ligated', 'true');
  byId(RU_FIRST).setAttribute('ligated', 'true');
  byId(RU_SECOND).setAttribute('ligated', 'true');
  return new XMLSerializer().serializeToString(doc);
}

describe('Square ligated="false" (#1411)', () => {
  before(() => clearNeonDb());
  after(() => clearNeonDb(true));

  beforeEach(() => {
    cy.clearLocalStorage();
    cy.visitEditor('/editor.html?manifest=test');
    cy.clickAndExpectClass('#selByNc', 'is-active');
  });

  it('untoggled pair: each half selects alone and reads as a clivis', () => {
    cy.get('#displayInfo').check({ force: true });
    hoverInfo().should('contain', 'Shape: Clivis');

    connectThenUntoggle();

    expectSelectsAlone(FIRST, SECOND);
    expectSelectsAlone(SECOND, FIRST);
    hoverInfo()
      .should('contain', 'Shape: Clivis')
      .and('not.contain', 'Ligature');

    // Saved and reopened, the page holds ligated="false" and behaves the same.
    cy.get('#save').click({ force: true });
    cy.contains('Saved', { timeout: 15000 }).should('exist');
    cy.visitEditor('/editor.html?manifest=test');
    cy.clickAndExpectClass('#selByNc', 'is-active');
    readMei().then((doc) => {
      expect(ligatedOf(doc, FIRST), 'reopened: first').to.equal('false');
      expect(ligatedOf(doc, SECOND), 'reopened: second').to.equal('false');
    });
    expectSelectsAlone(FIRST, SECOND);
    expectSelectsAlone(SECOND, FIRST);
    hoverInfo()
      .should('contain', 'Shape: Clivis')
      .and('not.contain', 'Ligature');
  });

  it('a lone ligated="false" is not an incomplete oblique', () => {
    connectThenUntoggle();

    // Delete the second half; the first keeps Verovio's ligated="false".
    click(ELSEWHERE);
    cy.get(`#${ELSEWHERE}`).should('have.class', 'selected');
    click(SECOND);
    cy.get('.nc.selected').should('have.length', 1);
    cy.get('#delete').click();
    cy.get(`#${SECOND}`).should('not.exist');
    readMei().then((doc) => {
      expect(ligatedOf(doc, FIRST), 'after delete').to.equal('false');
    });

    // MEI Actions > Untoggle invalid oblique: nothing to fix.
    cy.get('#untoggle-invalid-oblique').click({ force: true });
    cy.contains('No invalid obliques found').should('exist');
    readMei().then((doc) => {
      expect(ligatedOf(doc, FIRST), 'after invalid-oblique check').to.equal(
        'false',
      );
    });

    // Exported and opened as a new document: no incomplete-oblique error,
    // and the nc still selects on its own.
    exportedMei().then((mei) => importAndOpen(mei, 'ligated-false-1411'));
    readMei().then((doc) => {
      expect(ligatedOf(doc, FIRST), 'imported').to.equal('false');
    });
    cy.wait(1000);
    cy.contains('incomplete oblique').should('not.exist');
    click(ELSEWHERE);
    cy.get(`#${ELSEWHERE}`).should('have.class', 'selected');
    click(FIRST);
    cy.get(`#${FIRST}`).should('have.class', 'selected');
    cy.get('.nc.selected').should('have.length', 1);
  });

  it('import: an untoggled pair before two ligatures is not an incomplete oblique', () => {
    importSixNc('ligated-six-import-1411');
    cy.wait(1000);
    cy.contains('incomplete oblique').should('not.exist');
  });

  it('Untoggle invalid oblique: an untoggled pair before two ligatures is left alone', () => {
    importSixNc('ligated-six-button-1411');
    cy.get('#untoggle-invalid-oblique').click({ force: true });
    cy.contains('No invalid obliques found').should('exist');
    readMei().then((doc) => expectSixLigated(doc, 'after invalid-oblique check'));
  });

  it('Untoggle invalid oblique: a lone half is not paired across syllables', () => {
    readMei().then((doc) =>
      importAndOpen(twoSyllableMei(doc), 'ligated-two-syllables-1411'),
    );
    readMei().then((doc) => {
      expect(ligatedOf(doc, HE_LONE), 'imported: lone half').to.equal('true');
      expect(ligatedOf(doc, RU_SECOND), 'imported: next pair').to.equal('true');
    });
    cy.get('#untoggle-invalid-oblique').click({ force: true });
    cy.contains('Untoggled invalid obliques').should('exist');
    readMei().then((doc) => {
      expect(ligatedOf(doc, FIRST), 'he nc 1').to.equal('false');
      expect(ligatedOf(doc, SECOND), 'he nc 2').to.equal('false');
      expect(ligatedOf(doc, HE_LONE), 'he nc 3 (lone)').to.equal(null);
      expect(ligatedOf(doc, RU_FIRST), 'ru nc 1').to.equal('true');
      expect(ligatedOf(doc, RU_SECOND), 'ru nc 2').to.equal('true');
    });
  });
});
