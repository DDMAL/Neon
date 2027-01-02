/**
 * Panning and zooming the page with the wheel, Shift+drag and two fingers.
 *
 * Every gesture is checked by how far the viewBox moved, in page units:
 * moving the pointer by N CSS px must move the page by N / scale units.
 */

/** viewBox of the page as numbers. */
function viewBox(doc: Document): number[] {
  return doc
    .querySelector('#svg_group')
    .getAttribute('viewBox')
    .split(' ')
    .map(Number);
}

/** Page units per CSS px. */
function unitsPerPx(doc: Document): number {
  return 1 / doc.querySelector<SVGSVGElement>('#svg_group').getScreenCTM().a;
}

/** Run `gesture`, then expect the viewBox to have moved by (dx, dy) CSS px. */
function expectPan(
  gesture: (win: Cypress.AUTWindow) => void,
  dx: number,
  dy: number,
): void {
  cy.window().then((win) => {
    const doc = win.document;
    const before = viewBox(doc);
    const scale = unitsPerPx(doc);
    gesture(win);
    cy.document().should((after) => {
      const now = viewBox(after);
      expect(now[0] - before[0], 'x').to.be.closeTo(dx * scale, scale);
      expect(now[1] - before[1], 'y').to.be.closeTo(dy * scale, scale);
      expect(now.slice(2), 'size').to.deep.equal(before.slice(2));
    });
  });
}

function wheel(win: Cypress.AUTWindow, init: WheelEventInit): WheelEvent {
  const event = new win.WheelEvent('wheel', {
    bubbles: true,
    cancelable: true,
    clientX: 400,
    clientY: 400,
    ...init,
  });
  win.document.querySelector('#svg_group').dispatchEvent(event);
  return event;
}

/** A press-move-release with the mouse, on the page or `target`. */
function mouseDrag(
  win: Cypress.AUTWindow,
  dx: number,
  dy: number,
  shiftKey: boolean,
): void {
  const target = win.document.querySelector('#svg_group');
  const at = (type: string, x: number, y: number) =>
    new win.MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      view: win,
      clientX: 400 + x,
      clientY: 400 + y,
      shiftKey,
    });
  target.dispatchEvent(at('mousedown', 0, 0));
  // d3-drag listens for moves and the release on the window.
  win.dispatchEvent(at('mousemove', dx / 2, dy / 2));
  win.dispatchEvent(at('mousemove', dx, dy));
  win.dispatchEvent(at('mouseup', dx, dy));
}

/** A touch event with `points` as the fingers that touch, move or lift. */
function touch(
  win: Cypress.AUTWindow,
  type: 'touchstart' | 'touchmove' | 'touchend',
  points: [number, number][],
): void {
  const target = win.document.querySelector('#svg_group');
  const touches = points.map(
    ([x, y], identifier) =>
      new win.Touch({
        identifier,
        target,
        screenX: x,
        screenY: y,
        clientX: x,
        clientY: y,
      }),
  );
  // Lifted fingers are no longer on the screen.
  const onScreen = type === 'touchend' ? [] : touches;
  target.dispatchEvent(
    new win.TouchEvent(type, {
      bubbles: true,
      cancelable: true,
      touches: onScreen,
      targetTouches: onScreen,
      changedTouches: touches,
    }),
  );
}

describe('pan and zoom gestures', () => {
  beforeEach(() => {
    cy.visitEditor('/editor.html?manifest=test');
  });

  it('wheel: scrolls the page both ways and keeps the browser from scrolling', () => {
    expectPan(
      (win) => {
        const event = wheel(win, { deltaX: 0, deltaY: 100 });
        expect(event.defaultPrevented, 'default prevented').to.equal(true);
      },
      0,
      100,
    );
    expectPan((win) => void wheel(win, { deltaX: 60, deltaY: -40 }), 60, -40);
  });

  it('shift + wheel: zooms and updates the slider', () => {
    cy.window().then((win) => {
      wheel(win, { deltaX: -100, deltaY: 0, shiftKey: true });
    });
    cy.get('#zoomOutput').should('have.value', '200');
    cy.get('#zoomSlider').should('have.value', '200');
    cy.get('#svg_group').should(($svg) => {
      expect(Number($svg.attr('viewBox').split(' ')[2])).to.be.closeTo(2436, 1);
    });
    // Limits: 25% and 400%
    cy.window().then((win) => {
      wheel(win, { deltaX: -10000, deltaY: 0, shiftKey: true });
    });
    cy.get('#zoomOutput').should('have.value', '400');
    cy.window().then((win) => {
      wheel(win, { deltaX: 10000, deltaY: 0, shiftKey: true });
    });
    cy.get('#zoomOutput').should('have.value', '25');
  });

  it('shift + drag: pans the page and selects nothing', () => {
    cy.get('body').trigger('keydown', {
      key: 'Shift',
      code: 'ShiftLeft',
    });
    expectPan((win) => mouseDrag(win, 60, 40, true), -60, -40);
    cy.get('body').trigger('keyup', {
      key: 'Shift',
      code: 'ShiftLeft',
    });
    cy.get('.selected').should('not.exist');
    cy.get('#selectRect').should('not.exist');
  });

  it('shift held without a key event: a drag still pans', () => {
    expectPan((win) => mouseDrag(win, -30, 50, true), 30, -50);
    cy.get('.selected').should('not.exist');
  });

  it('two fingers: pan the page, until they lift', () => {
    expectPan(
      (win) => {
        touch(win, 'touchstart', [
          [300, 300],
          [350, 300],
        ]);
        touch(win, 'touchmove', [
          [340, 320],
          [390, 320],
        ]);
        touch(win, 'touchend', [
          [340, 320],
          [390, 320],
        ]);
      },
      -40,
      -20,
    );
    expectPan(
      (win) => {
        touch(win, 'touchmove', [
          [500, 500],
          [550, 500],
        ]);
      },
      0,
      0,
    );
  });

  it('one finger: does not pan the page', () => {
    expectPan(
      (win) => {
        touch(win, 'touchstart', [[300, 300]]);
        touch(win, 'touchmove', [[340, 320]]);
        touch(win, 'touchend', [[340, 320]]);
      },
      0,
      0,
    );
  });

  it('drag: draws a selection box and selects the glyphs inside it', () => {
    cy.clickAndExpectClass('#selByNeume', 'is-active');
    cy.window().then((win) => {
      const target = win.document.querySelector('#svg_group');
      const at = (type: string, x: number, y: number) =>
        new win.MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          view: win,
          clientX: x,
          clientY: y,
        });
      const box = win.document
        .querySelector('.neume')
        .getBoundingClientRect();
      const [x0, y0] = [box.left - 8, box.top - 8];
      const [x1, y1] = [box.right + 60, box.bottom + 8];
      target.dispatchEvent(at('mousedown', x0, y0));
      win.dispatchEvent(at('mousemove', x1, y1));
      const rect = win.document.querySelector('#selectRect');
      expect(rect, 'selection box').to.not.equal(null);
      const drawn = rect.getBoundingClientRect();
      // getBoundingClientRect leaves out the stroke
      expect(drawn.left).to.be.closeTo(x0, 3);
      expect(drawn.top).to.be.closeTo(y0, 3);
      expect(drawn.width).to.be.closeTo(x1 - x0, 4);
      expect(drawn.height).to.be.closeTo(y1 - y0, 4);
      win.dispatchEvent(at('mouseup', x1, y1));
    });
    cy.get('#selectRect').should('not.exist');
    cy.get('.neume').first().should('have.class', 'selected');
    cy.get('.neume.selected').its('length').should('be.greaterThan', 1);
  });
});

export {};
