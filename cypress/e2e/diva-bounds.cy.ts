/**
 * Diva (multi-page) view: editing handles and the drag out-of-page check.
 * https://github.com/DDMAL/Neon/issues/1392
 * https://github.com/DDMAL/Neon/issues/1409
 *
 * Diva has no `#bgimg`; the page bounds come from the page's Verovio SVG
 * (`svg.definition-scale`). Before this was fixed the lookup missed the page
 * in Diva and the check let every move through.
 *
 * The bundled Diva sample (Salzinnes) points at a IIIF manifest that no
 * longer exists, so the pages are served here from fixtures: a two-canvas
 * IIIF manifest over the existing CDN-Hsmu 001r / 002r MEI, with a plain
 * tile image.
 *
 * Edits are checked where they leave Neon: every editor action posted to the
 * Verovio worker is recorded, and the re-rendered staff (drawn by Verovio
 * from the edited MEI) is compared.
 */
import {
  clearNeonDb,
  downloadMei,
  readMei,
  staffZone,
} from '../support/neon-mei';

type EditMessage = { action: string; editorAction: unknown };

function openDiva(manifest?: object): void {
  cy.intercept(
    'GET',
    '**/samples/manifests/diva-test.jsonld',
    manifest ? { body: manifest } : { fixture: 'diva/neon-manifest.json' },
  );
  cy.intercept('GET', '**/__diva__/manifest.json', {
    fixture: 'diva/iiif-manifest.json',
    headers: { 'content-type': 'application/json' },
  });
  cy.intercept('GET', '**/__diva__/img/**', {
    fixture: 'diva/tile.jpg',
    headers: { 'content-type': 'image/jpeg' },
  });
  cy.visit('/editor.html?manifest=diva-test', {
    onBeforeLoad(win) {
      // Record every editor action Neon sends to the Verovio worker.
      const edits: EditMessage[] = [];
      (win as unknown as { __edits: EditMessage[] }).__edits = edits;
      const post = win.Worker.prototype.postMessage;
      win.Worker.prototype.postMessage = function (
        this: Worker,
        message: EditMessage,
        ...rest: unknown[]
      ) {
        if (message?.action === 'edit') edits.push(message);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return (post as any).call(this, message, ...rest);
      };
    },
  });
  cy.get('.diva-inner', { timeout: 30000 }).should('exist');
  cy.get('.active-page .staff', { timeout: 30000 }).should('exist');
  cy.wait(1500);
}

/** Select the first staff of the active page by clicking its first line. */
function selectFirstStaff(): void {
  cy.get('#selByStaff').click({ force: true });
  cy.get('.active-page .staff')
    .first()
    .then(($staff) => {
      const line = $staff[0].querySelector('path').getBoundingClientRect();
      cy.get('.active-page .definition-scale').then(($page) => {
        const page = $page[0].getBoundingClientRect();
        cy.wrap($page).click(
          line.left + line.width / 2 - page.left,
          line.top + line.height / 2 - page.top,
          { force: true },
        );
      });
    });
  cy.get('.active-page .staff').first().should('have.class', 'selected');
  cy.get('#p-Left').should('exist');
}

/** Page-margin CTM of the active page (content units -> screen px). */
function pageMatrix(doc: Document): DOMMatrix {
  return doc
    .querySelector<SVGGraphicsElement>('.active-page .page-margin')
    .getScreenCTM();
}

/** Drag the selected staff by (dx, dy) page units, grabbing its first line. */
function dragStaffByUnits(dx: number, dy: number): void {
  cy.window().then((win) => {
    cy.get('.active-page .staff.selected').then(($staff) => {
      const staff = $staff[0] as unknown as SVGGraphicsElement;
      const k = staff.getScreenCTM().a;
      const g = staff.getBoundingClientRect();
      const line = staff.querySelector('path').getBoundingClientRect();
      const x = line.left + line.width / 2 - g.left;
      const y = line.top + line.height / 2 - g.top;
      cy.wrap($staff)
        .trigger('mousedown', x, y, { force: true, which: 1, view: win })
        .trigger('mousemove', x + dx * k, y + dy * k, { force: true })
        .trigger('mouseup', { force: true, view: win });
    });
  });
  // d3-drag swallows the next click for one task after a drag ends.
  cy.wait(100);
}

function firstLine(): Cypress.Chainable<string> {
  return cy.get('.active-page .staff path').first().invoke('attr', 'd');
}

/** Editor actions posted to the Verovio worker so far. */
function edits(): Cypress.Chainable<EditMessage[]> {
  return cy
    .window()
    .then((win) => (win as unknown as { __edits: EditMessage[] }).__edits);
}

/** Start point (x, y) of a staff line path `M x y L ...`. */
function lineStart(d: string): [number, number] {
  const [, x, y] = d.match(/^M\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/);
  return [Number(x), Number(y)];
}

function scrollToSecondPage(): void {
  cy.get('.diva-viewport').then(($viewport) => {
    $viewport[0].scrollTop = $viewport[0].scrollHeight;
  });
}

/** Scroll to the last page and wait until it is the one being edited. */
function goToSecondPage(): void {
  scrollToSecondPage();
  cy.get('#neon-container-1.active-page .staff', { timeout: 15000 }).should(
    'exist',
  );
  cy.wait(1500);
}

/** Move the active page's first staff left; yields its new first line. */
function moveFirstStaff(): Cypress.Chainable<string> {
  selectFirstStaff();
  return firstLine().then((before) => {
    dragStaffByUnits(-150, 0);
    firstLine().should('not.equal', before);
    return firstLine();
  });
}

describe('Diva: editing handles and drag bounds', () => {
  beforeEach(() => {
    clearNeonDb();
    openDiva();
  });

  after(() => {
    clearNeonDb(true);
  });

  it('page bounds come from the page SVG and match the MEI surface', () => {
    cy.get('#bgimg').should('not.exist');
    cy.get('.active-page .definition-scale').should(($page) => {
      const box = ($page[0] as unknown as SVGSVGElement).viewBox.baseVal;
      // CDN-Hsmu 001r surface: lrx="7758" lry="9853"
      expect([box.x, box.y, box.width, box.height]).to.deep.equal([
        0, 0, 7758, 9853,
      ]);
    });
  });

  it('handles keep their CSS size through Diva zoom', () => {
    selectFirstStaff();
    cy.get('#p-Left').should(($c) => {
      expect($c[0].getBoundingClientRect().width).to.be.closeTo(12, 0.6);
    });
    cy.get('.diva-zoom-in-button').first().click({ force: true });
    cy.wait(2000);
    cy.get('#p-Left').should(($c) => {
      expect($c[0].getBoundingClientRect().width).to.be.closeTo(12, 0.6);
    });
  });

  it('allowed: a legal staff move is sent and redrawn', () => {
    selectFirstStaff();
    edits().then((e) => expect(e, 'no edit before the drag').to.have.length(0));
    firstLine().then((before) => {
      dragStaffByUnits(-150, 0);
      firstLine().should('not.equal', before);
      cy.contains('Drag action failed').should('not.exist');
      cy.document().then((doc) => {
        // One CSS px is 1/k units at Diva's zoom; allow about a pixel.
        const tolerance = Math.max(3, 1.5 / pageMatrix(doc).a);
        edits().then((e) => {
          expect(e, 'one edit sent').to.have.length(1);
          const chain = e[0].editorAction as {
            action: string;
            param: Array<{ action: string; param: { x: number; y: number } }>;
          };
          expect(chain.action).to.equal('chain');
          expect(chain.param[0].action).to.equal('drag');
          expect(chain.param[0].param.x).to.be.closeTo(-150, tolerance);
          expect(chain.param[0].param.y).to.be.closeTo(0, tolerance);
        });
        firstLine().then((after) => {
          const [x0, y0] = lineStart(before);
          const [x1, y1] = lineStart(after);
          expect(x1 - x0, 'redrawn staff moved').to.be.closeTo(-150, tolerance);
          expect(y1 - y0).to.be.closeTo(0, tolerance);
        });
      });
    });
  });

  it('blocked: glyphs above the staff would leave the page; restored', () => {
    selectFirstStaff();
    cy.document().then((doc) => {
      const m = pageMatrix(doc);
      const staff = doc.querySelector('.active-page .staff.selected');
      const top = (sel: string): number =>
        (Math.min(
          ...Array.from(staff.querySelectorAll(sel))
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.width > 0 || r.height > 0)
            .map((r) => r.top),
        ) -
          m.f) /
        m.d;
      const glyphTop = top('use');
      const linesTop = top('path');
      expect(glyphTop, 'a glyph sits above the staff lines').to.be.lessThan(
        linesTop - 10,
      );
      // Highest glyph ends above the page, staff lines stay on it.
      firstLine().then((d) => {
        dragStaffByUnits(0, -(glyphTop + (linesTop - glyphTop) / 2));
        cy.contains('Drag action failed').should('be.visible');
        firstLine().should('equal', d);
        cy.get('.active-page .staff')
          .first()
          .should('not.have.attr', 'transform');
      });
    });
    edits().then((e) => expect(e, 'no edit sent').to.have.length(0));
  });

  it('blocked: staff lines would leave the page; restored', () => {
    selectFirstStaff();
    cy.document().then((doc) => {
      const m = pageMatrix(doc);
      const left =
        (doc
          .querySelector('.active-page .staff.selected path')
          .getBoundingClientRect().left -
          m.e) /
        m.a;
      firstLine().then((d) => {
        dragStaffByUnits(-(left + 300), 0);
        cy.contains('Drag action failed').should('be.visible');
        firstLine().should('equal', d);
      });
    });
    edits().then((e) => expect(e, 'no edit sent').to.have.length(0));
  });

  it('second page: scrolling makes it active and its own staff is selected', () => {
    cy.get('#neon-container-0').should('have.class', 'active-page');
    goToSecondPage();
    cy.get('#neon-container-0').should('not.have.class', 'active-page');
    selectFirstStaff();
    cy.get('#neon-container-0 .staff.selected').should('not.exist');
  });

  it('text boxes: clicking one selects its syl and shows the resize frame', () => {
    cy.get('#displayBBox').click({ force: true });
    cy.get('#selByBBox').click({ force: true });
    cy.get('.active-page .sylTextRect-display').first().click({ force: true });
    cy.get('.syl.selected').should('have.length', 1);
    cy.get('#resizeRect').should('have.length', 1);
  });

  it('display panel: opacity and highlighting work on Diva pages', () => {
    const setSlider = (id: string, value: number) => {
      cy.get(id).invoke('val', value).trigger('input', { force: true });
    };
    setSlider('#opacitySlider', 0);
    cy.get('.neon-container').first().should('have.css', 'opacity', '0');
    setSlider('#opacitySlider', 100);
    cy.get('.neon-container').first().should('have.css', 'opacity', '1');
    setSlider('#bgOpacitySlider', 0);
    cy.get('.diva-viewer-canvas').should('have.css', 'opacity', '0');
    setSlider('#bgOpacitySlider', 100);
    cy.get('.diva-viewer-canvas').should('have.css', 'opacity', '1');
    cy.get('#highlight-button').click({ force: true });
    cy.get('#highlight-syllable').click({ force: true });
    cy.get('.active-page .syllable').first().should('have.class', 'highlighted');
  });
});

describe('Diva: File and MEI Actions menus', () => {
  beforeEach(() => {
    clearNeonDb();
    openDiva();
  });

  after(() => {
    clearNeonDb(true);
  });

  it('Save keeps the edits of every page', () => {
    moveFirstStaff().then((page1) => {
      goToSecondPage();
      moveFirstStaff().then((page2) => {
        cy.get('#file-saved').should('have.attr', 'alt', 'You have unsaved work');
        cy.get('#save').click({ force: true });
        cy.contains('.neon-notification-success', 'Saved').should('exist');
        cy.get('#file-saved').should('have.attr', 'alt', 'Your work is saved');

        openDiva();
        firstLine().should('equal', page1);
        goToSecondPage();
        firstLine().should('equal', page2);
      });
    });
  });

  it('the "s" key saves', () => {
    moveFirstStaff().then((moved) => {
      cy.get('body').trigger('keydown', { key: 's', code: 'KeyS' });
      cy.contains('.neon-notification-success', 'Saved').should('exist');

      openDiva();
      firstLine().should('equal', moved);
    });
  });

  it('Download MEI gives the active page, with its edits', () => {
    goToSecondPage();
    cy.get('.active-page .staff')
      .first()
      .invoke('attr', 'id')
      .then((id) => {
        readMei().then((before) => {
          moveFirstStaff();
          readMei().then((after) => {
            expect(staffZone(after, id).ulx).to.be.lessThan(
              staffZone(before, id).ulx,
            );
          });
        });
      });
  });

  it('Download MEI gives the page on screen, even before it has loaded', () => {
    const ncIds = (mei: Document) =>
      Array.from(mei.getElementsByTagName('nc')).map((nc) =>
        nc.getAttribute('xml:id'),
      );
    downloadMei().then((first) => {
      expect(first.name).to.match(/001r\.mei$/);
      scrollToSecondPage();
      // Page 2 is on screen now; Neon loads it half a second later.
      cy.get('#neon-container-0').should('not.have.class', 'active-page');
      cy.get('#neon-container-1').should('not.exist');
      downloadMei().then((second) => {
        expect(second.name).to.match(/002r\.mei$/);
        expect(
          ncIds(second.mei).includes(ncIds(first.mei)[0]),
          'page 1 notes',
        ).to.equal(false);
        cy.get('#neon-container-1.active-page .nc', { timeout: 15000 })
          .should('exist')
          .first()
          .invoke('attr', 'id')
          .then((id) => {
            expect(ncIds(second.mei).includes(id), 'page 2 notes').to.equal(true);
          });
      });
    });
  });

  it('Download MEI says so when the page has no MEI', () => {
    cy.fixture('diva/neon-manifest.json').then((manifest) => {
      manifest.mei_annotations.pop();
      openDiva(manifest);
    });
    downloadMei().then((first) => expect(first.name).to.match(/001r\.mei$/));
    scrollToSecondPage();
    cy.get('#validation_status').should('have.text', 'No MEI');
    cy.get('#getmei').click({ force: true });
    cy.contains('This page has no MEI to download').should('exist');
    // Still only the download of page 1
    cy.window().its('__downloads').should('have.length', 1);
  });

  it('Revert asks once; Cancel keeps the saved edit, OK restores the page', () => {
    let asked = 0;
    let answer = false;
    cy.on('window:confirm', () => {
      asked++;
      return answer;
    });
    firstLine().then((original) => {
      moveFirstStaff().then((moved) => {
        cy.get('#save').click({ force: true });
        cy.contains('.neon-notification-success', 'Saved').should('exist');

        cy.get('#revert').click({ force: true });
        cy.then(() => expect(asked, 'questions asked').to.equal(1));
        firstLine().should('equal', moved);

        cy.then(() => (answer = true));
        cy.get('#revert').click({ force: true });
        cy.get('.active-page .staff path:first', { timeout: 30000 }).should(
          'have.attr',
          'd',
          original,
        );
        cy.then(() => expect(asked, 'questions asked').to.equal(2));
      });
    });
  });
});

export {};
