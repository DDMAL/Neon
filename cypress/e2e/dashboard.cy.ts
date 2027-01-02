/**
 * Dashboard: samples, folders, upload, rename, trash, and opening an uploaded
 * page in the editor. The file tree lives in localStorage ("neon-fs"), the
 * uploaded pages in PouchDB ("Neon-User-Storage").
 */

const UPLOADS_DB = '_pouch_Neon-User-Storage';

function clearDb(name: string): void {
  cy.then(
    () =>
      new Cypress.Promise<void>((resolve, reject) => {
        const request = window.indexedDB.deleteDatabase(name);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
        // Deleted as soon as the open page is left.
        request.onblocked = () => resolve();
      }),
  );
}

const tile = (name: string) => cy.contains('.document-entry', name);

function createFolder(name: string): void {
  cy.get('#add-folder-button').click();
  cy.get('#dashboard_input').clear();
  cy.get('#dashboard_input').type(name);
  cy.get('#confirm_dashboard').click();
  tile(name).should('have.class', 'folder-entry');
}

/** Upload the bundled "test" page under `name`. */
function upload(name: string, notation: 'square' | 'hufnagel' = 'square'): void {
  cy.get('#upload-new-doc-button').click();
  cy.get('#initial_upload_area').selectFile(
    [
      {
        contents: 'deployment/server/samples/mei/test.mei',
        fileName: `${name}.mei`,
      },
      {
        contents: 'deployment/server/samples/img/test.png',
        fileName: `${name}.png`,
      },
    ],
    { action: 'drag-drop' },
  );
  cy.get(`#mei_list input[value="${name}.mei"]`).check({ force: true });
  cy.get(`#image_list input[value="${name}.png"]`).check({ force: true });
  cy.get('#make_pair').click();
  cy.get('#paired_list .folio_item').should('contain.text', name);
  cy.get(`input[name="upload_notation_type"][value="${notation}"]`).check();
  cy.get('#upload_button').click();
  cy.get('#info-badge', { timeout: 15000 }).should(
    'contain.text',
    `Uploaded files: ${name}`,
  );
  tile(name).should('have.class', 'folio-entry').and('have.class', 'new-upload');
}

function reload(): void {
  cy.reload();
  tile('Trash').should('exist');
}

beforeEach(() => {
  clearDb(UPLOADS_DB);
  clearDb('_pouch_Neon');
  cy.clearLocalStorage();
  cy.visit('/dashboard.html');
  tile('Trash').should('exist');
});

describe('dashboard', () => {
  it('lists the samples and opens one in the editor', () => {
    cy.window().then((win) => cy.stub(win, 'open').as('open'));
    tile('Samples').dblclick();
    cy.get('.document-entry').should('have.length', 7);
    tile('CDN-Hsmu_M2149.L4_001r').dblclick();
    cy.get('@open').should(
      'have.been.calledWith',
      './editor.html?manifest=CDN-Hsmu_M2149.L4_001r',
    );
  });

  it('folders: create, enter, go back, rename, and keep them after a reload', () => {
    createFolder('Chants');
    tile('Chants').dblclick();
    cy.get('#nav-path-container').should('contain.text', 'Chants');
    cy.get('.document-entry').should('not.exist');
    cy.get('#fs-back-btn').click();
    tile('Chants').rightclick();
    cy.get('#cm-rename-btn').click();
    cy.get('#dashboard_input').clear();
    cy.get('#dashboard_input').type('Hymns');
    cy.get('#confirm_dashboard').click();
    tile('Hymns').should('exist');
    reload();
    tile('Hymns').should('exist');
    cy.contains('.document-entry', 'Chants').should('not.exist');
  });

  it('upload: stored, renamed, opened in the editor and edited text saved', () => {
    upload('mypage');
    reload();
    tile('mypage').rightclick();
    cy.get('#cm-rename-btn').click();
    cy.get('#dashboard_input').clear();
    cy.get('#dashboard_input').type('renamed');
    cy.get('#confirm_dashboard').click();
    // Renaming rewrites the stored page, image included.
    cy.contains('.document-entry', 'renamed', { timeout: 20000 })
      .invoke('attr', 'id')
      .then((id) => {
        cy.visitEditor(`/editor.html?storage=${id}`);
        cy.get('#filename').should('contain.text', 'renamed');
        cy.get('.nc').its('length').should('be.greaterThan', 100);

        // An edit and a save must survive reopening the page.
        cy.get('#displayText').click({ force: true });
        cy.get('#syl_text span').first().click();
        cy.get('#neon-modal-window-edit-text-input').clear();
        cy.get('#neon-modal-window-edit-text-input').type('kept');
        cy.get('#neon-modal-window-edit-text-save').click();
        cy.get('.syl').first().should('contain.text', 'kept');
        cy.get('#save').click({ force: true });
        cy.contains('Saved', { timeout: 15000 }).should('exist');
        cy.visitEditor(`/editor.html?storage=${id}`);
        cy.get('.syl').first().should('contain.text', 'kept');
      });
  });

  it('upload as Hufnagel converts the MEI', () => {
    upload('gothic', 'hufnagel');
    tile('gothic')
      .invoke('attr', 'id')
      .then((id) => {
        cy.visitEditor(`/editor.html?storage=${id}`);
        cy.get('#notation-type-label').should('contain', 'Hufnagel');
      });
  });

  it('trash: put a page back, then delete it for good', () => {
    upload('unwanted');
    tile('unwanted').click();
    cy.get('#remove-doc').click();
    cy.contains('.document-entry', 'unwanted').should('not.exist');

    tile('Trash').dblclick();
    tile('unwanted').rightclick();
    cy.get('#cm-recover-btn').click();
    cy.contains('.document-entry', 'unwanted').should('not.exist');
    // End the right-click first: pressing Back straight after one throws an
    // (otherwise harmless) error, because Back is replaced while handling it.
    cy.get('#main-section-content').click('bottom');
    cy.get('#fs-back-btn').click();
    tile('unwanted').click();
    cy.get('#remove-doc').click();

    tile('Trash').dblclick();
    tile('unwanted')
      .invoke('attr', 'id')
      .then((id) => {
        cy.on('window:confirm', () => true);
        tile('unwanted').click();
        cy.get('#fs-delete-btn').click();
        cy.contains('.document-entry', 'unwanted').should('not.exist');
        cy.reload();
        tile('Trash').dblclick();
        cy.contains('.document-entry', 'unwanted').should('not.exist');
        // Gone from the database too: PouchDB keeps only a deletion marker.
        cy.then(
          () =>
            new Cypress.Promise<boolean>((resolve, reject) => {
              const open = window.indexedDB.open(UPLOADS_DB);
              open.onerror = () => reject(open.error);
              open.onsuccess = () => {
                const get = open.result
                  .transaction('document-store')
                  .objectStore('document-store')
                  .get(id);
                get.onerror = () => reject(get.error);
                get.onsuccess = () => {
                  open.result.close();
                  resolve(get.result.deletedOrLocal === '1');
                };
              };
            }),
        ).should('equal', true);
      });
  });
});

describe('landing page', () => {
  it('loads without errors and leads to the dashboard', () => {
    cy.visit('/');
    cy.get('#access-files-btn-header').should('be.visible').click();
    cy.location('pathname').should('contain', 'dashboard');
  });
});

export {};
