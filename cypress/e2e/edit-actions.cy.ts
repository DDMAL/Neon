/**
 * Editing a page: selection modes, insert, delete, undo / redo, syllable text,
 * the info box and the exported MEI.
 */
import { clearNeonDb, meiContent, readMei } from '../support/neon-mei';

/** A syllable continued on the next line: `precedes` / `follows` halves. */
const SPLIT = {
  first: '#m-dd581498-a057-4203-87f3-abd5df849a5d',
  second: '#m-2c0c7b95-c1ac-4a4e-9094-d2777d811da9',
};

/** Click the page at the middle of the first staff's lines, `dx` px along. */
function clickOnStaff(dx = 0): void {
  cy.get('.staff')
    .first()
    .then(($staff) => {
      const lines = Array.from($staff[0].querySelectorAll('path')).map((p) =>
        p.getBoundingClientRect(),
      );
      const x = (lines[0].left + lines[0].right) / 2 + dx;
      const y =
        (lines[0].top + lines[lines.length - 1].bottom) / 2;
      cy.window().then((win) => {
        win.document.querySelector('#svg_group').dispatchEvent(
          new win.MouseEvent('click', {
            bubbles: true,
            view: win,
            clientX: x,
            clientY: y,
          }),
        );
      });
    });
}

function count(selector: string): Cypress.Chainable<number> {
  return cy.get('#svg_group').then(($svg) => $svg.find(selector).length);
}

beforeEach(() => {
  clearNeonDb();
  cy.clearLocalStorage();
  cy.visitEditor('/editor.html?manifest=test');
});
after(() => clearNeonDb(true));

describe('selection modes', () => {
  const modes: [string, string][] = [
    ['#selByNc', '.nc'],
    ['#selByNeume', '.neume'],
    ['#selBySyllable', '.syllable'],
  ];
  modes.forEach(([button, element]) => {
    it(`${button}: clicking a glyph selects its ${element}`, () => {
      cy.clickAndExpectClass(button, 'is-active');
      cy.get('.nc use').first().click({ force: true });
      cy.get(element).first().should('have.class', 'selected');
      cy.get('body').type('{esc}');
      cy.get('.selected').should('not.exist');
    });
  });

  it('a syllable split over two lines is selected as a whole', () => {
    cy.clickAndExpectClass('#selBySyllable', 'is-active');
    cy.get(`${SPLIT.first} .nc use`).first().click({ force: true });
    cy.get(SPLIT.first).should('have.class', 'selected');
    cy.get(SPLIT.second).should('have.class', 'selected');
  });

  it('text boxes: one per syl, selected by click, resizable, and only they are selected', () => {
    cy.get('#displayBBox').click({ force: true });
    count('.syl').then((syls) => {
      expect(syls).to.be.greaterThan(100);
      cy.get('.sylTextRect-display').should('have.length', syls);
    });
    cy.clickAndExpectClass('#selByBBox', 'is-active');
    cy.get('.sylTextRect-display').first().click({ force: true });
    cy.get('.syl.selected').should('have.length', 1);
    cy.get('#resizeRect').should('have.length', 1);
    cy.get('.selected:not(.syl)').should('not.exist');
    cy.get('body').type('{esc}');
    cy.get('.selected').should('not.exist');

    // A drag over the page selects text boxes, not the glyphs around them.
    cy.window().then((win) => {
      const page = win.document
        .querySelector('.staff')
        .getBoundingClientRect();
      const send = (target: EventTarget, type: string, x: number, y: number) =>
        target.dispatchEvent(
          new win.MouseEvent(type, {
            bubbles: true,
            view: win,
            clientX: x,
            clientY: y,
          }),
        );
      const [x, y] = [page.left - 20, page.top - 20];
      send(win.document.querySelector('#svg_group'), 'mousedown', x, y);
      send(win, 'mousemove', x + 300, y + 200);
      send(win, 'mouseup', x + 300, y + 200);
    });
    cy.get('.syl.selected').its('length').should('be.greaterThan', 1);
    cy.get('.selected:not(.syl)').should('not.exist');
    cy.get('#resizeRect').should('not.exist');
  });

  it('syllable highlighting: a text box has the colour of its syllable, red once selected', () => {
    cy.get('#displayBBox').click({ force: true });
    cy.clickAndExpectClass('#selByBBox', 'is-active');
    cy.get('#highlight-button').click();
    cy.get('#highlight-syllable').click();
    cy.get('.syllable').first().should('have.class', 'highlighted');
    cy.get('.sylTextRect-display').should(($rects) => {
      const fill = (el: Element) => el.ownerDocument.defaultView.getComputedStyle(el).fill;
      expect(fill($rects[0])).to.equal(fill($rects[0].closest('.syllable')));
    });
    cy.get('.sylTextRect-display').first().click({ force: true });
    cy.get('.syl.selected .sylTextRect-display').should(
      'have.css',
      'fill',
      'rgb(221, 0, 0)',
    );
  });
});

describe('insert, delete, undo and redo', () => {
  it('delete a syllable, undo it, redo it', () => {
    count('.nc').then((before) => {
      cy.clickAndExpectClass('#selBySyllable', 'is-active');
      cy.get('.syllable .nc use').first().click({ force: true });
      cy.get('.syllable.selected').should('exist');
      cy.get('#delete').click();
      cy.get('.nc').should('have.length.lessThan', before);
      count('.nc').then((deleted) => {
        cy.get('#undo').click();
        cy.get('.nc').should('have.length', before);
        cy.get('#redo').click();
        cy.get('.nc').should('have.length', deleted);
      });
    });
  });

  it('insert a punctum', () => {
    count('.nc').then((before) => {
      cy.get('#punctum').click();
      cy.get('#punctum').should('have.class', 'is-active');
      clickOnStaff();
      cy.get('.nc').should('have.length', before + 1);
      readMei().then((mei) => {
        expect(mei.getElementsByTagName('nc').length).to.equal(before + 1);
      });
      cy.get('#returnToEditMode').click();
      cy.get('#returnToEditMode').should('not.exist');
    });
  });

  it('insert a grouping (Pes) adds one neume with two components', () => {
    count('.nc').then((ncs) => {
      count('.neume').then((neumes) => {
        cy.get('#groupingTab').click();
        cy.get('#pes').click();
        cy.get('#pes').should('have.class', 'is-active');
        clickOnStaff();
        cy.get('.neume').should('have.length', neumes + 1);
        cy.get('.nc').should('have.length', ncs + 2);
      });
    });
  });

  it('insert a staff with two clicks, marking the first corner', () => {
    count('.staff').then((before) => {
      cy.get('#systemTab').click();
      cy.get('#staff').click();
      const clickAt = (fx: number, fy: number) =>
        cy.window().then((win) => {
          const page = win.document
            .querySelector('#bgimg')
            .getBoundingClientRect();
          win.document.querySelector('#svg_group').dispatchEvent(
            new win.MouseEvent('click', {
              bubbles: true,
              view: win,
              clientX: page.left + page.width * fx,
              clientY: page.top + page.height * fy,
            }),
          );
        });
      clickAt(0.2, 0.02);
      cy.get('#staff-circle').should('exist');
      clickAt(0.8, 0.05);
      cy.get('.staff').should('have.length', before + 1);
      cy.get('#staff-circle').should('not.exist');
    });
  });
});

describe('revert', () => {
  it('asks once; Cancel keeps the saved edit, OK restores the page', () => {
    let asked = 0;
    let answer = false;
    cy.on('window:confirm', () => {
      asked++;
      return answer;
    });
    count('.nc').then((original) => {
      cy.clickAndExpectClass('#selBySyllable', 'is-active');
      cy.get('.syllable .nc use').first().click({ force: true });
      cy.get('#delete').click();
      cy.get('.nc').should('have.length.lessThan', original);
      cy.get('#save').click({ force: true });
      cy.contains('.neon-notification-success', 'Saved').should('exist');

      count('.nc').then((edited) => {
        cy.get('#revert').click({ force: true });
        cy.then(() => expect(asked, 'questions asked').to.equal(1));
        cy.get('.nc').should('have.length', edited);

        cy.then(() => (answer = true));
        cy.get('#revert').click({ force: true });
        cy.get('.nc', { timeout: 15000 }).should('have.length', original);
        cy.then(() => expect(asked, 'questions asked').to.equal(2));
      });
    });
  });
});

describe('text, info and export', () => {
  it('edit syllable text: shown on the page and written to the MEI', () => {
    cy.get('#displayText').click({ force: true });
    cy.get('#syl_text span').first().click();
    cy.get('#neon-modal-window-edit-text-input').clear();
    cy.get('#neon-modal-window-edit-text-input').type('neontest');
    cy.get('#neon-modal-window-edit-text-save').click();
    cy.get('#neon-modal-window-container').should('not.be.visible');
    cy.get('.syl').first().should('contain.text', 'neontest');
    cy.get('#syl_text span').first().should('contain.text', 'neontest');
    readMei().then((mei) => {
      expect(
        Array.from(mei.getElementsByTagName('syl')).map((s) => s.textContent),
      ).to.include('neontest');
    });
  });

  it('info box: describes a neume, a clef and a custos', () => {
    cy.get('#displayInfo').click({ force: true });
    const hover = (selector: string) =>
      cy.get(selector).first().trigger('mouseover', { force: true });
    hover('.neume');
    cy.contains('Pitch(es): ').should('exist');
    hover('.clef');
    cy.contains('Octave Displacement').should('contain.text', 'Shape: ');
    hover('.custos');
    cy.contains(/Pitch: [A-G]\d/).should('exist');
  });

  it('export: opening and exporting a page twice gives the same MEI', () => {
    readMei().then((first) => {
      expect(first.querySelector('parsererror')).to.equal(null);
      expect(first.getElementsByTagName('nc').length).to.be.greaterThan(100);
      readMei().then((second) => {
        expect(meiContent(second) === meiContent(first)).to.equal(true);
      });
    });
  });
});
