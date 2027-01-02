/**
 * Syllable text with characters outside ASCII must survive saving. Neon used
 * to garble "æ" and to fail on "œ" while still showing the work as saved.
 */
import { clearNeonDb, readMei } from '../support/neon-mei';

const PAGE = 'test';

/** Open a page with its text shown. */
function open(page = PAGE): void {
  cy.visitEditor(`/editor.html?manifest=${page}`);
  cy.get('#displayText').check({ force: true });
}

function firstSyllable(): Cypress.Chainable<string> {
  return cy.get('#syl_text .syl-text-side-panel').first().invoke('text');
}

function expectSyllable(text: string): void {
  firstSyllable().should((shown) => expect(shown.trim()).to.equal(text));
}

function setFirstSyllable(text: string): void {
  cy.get('#syl_text .syl-text-side-panel').first().click({ force: true });
  cy.get('#neon-modal-window-edit-text-input').clear();
  cy.get('#neon-modal-window-edit-text-input').type(`${text}{enter}`);
  expectSyllable(text);
}

function save(): void {
  cy.get('#save').click({ force: true });
  cy.contains('.neon-notification-success', 'Saved').should('exist');
}

describe('Accented text', () => {
  beforeEach(() => {
    clearNeonDb();
    cy.clearLocalStorage();
  });
  after(() => clearNeonDb(true));

  it('is kept by Save, twice, and by Download MEI', () => {
    open();
    setFirstSyllable('cæœ');
    save();

    open();
    expectSyllable('cæœ');
    setFirstSyllable('cæœé');
    save();

    open();
    expectSyllable('cæœé');
    readMei().then((mei) => {
      expect(mei.querySelector('syl').textContent.trim()).to.equal('cæœé');
    });
  });

  it('is restored on pages garbled by older versions', () => {
    cy.request(`/samples/mei/${PAGE}.mei`).then(({ body }) => {
      cy.request(`/samples/manifests/${PAGE}.jsonld`).then((response) => {
        const manifest =
          typeof response.body === 'string'
            ? JSON.parse(response.body)
            : response.body;
        const mei = body.replace('>he</syl>', '>heæ</syl>');
        // Not expect(mei): strings this size freeze the runner.
        expect(mei !== body, 'text replaced').to.equal(true);
        // What the old Save stored.
        manifest.mei_annotations[0].body =
          'data:application/mei+xml;base64,' + btoa(mei);
        cy.intercept('GET', '**/samples/manifests/old-save.jsonld', manifest);
      });
    });

    open('old-save');
    expectSyllable('heæ');
    setFirstSyllable('heæœ');
    save();

    open('old-save');
    expectSyllable('heæœ');
  });
});
