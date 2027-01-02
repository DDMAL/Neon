import {
  bindInsertTabs,
  initInsertEditControls,
  initSelectionButtons,
  updatePrimitiveTab,
  updateGroupingTab,
} from './Controls';
import * as Select from '../utils/Select';
import InsertHandler from './InsertHandler';
import NeonView from '../NeonView';
import * as SelectOptions from './SelectOptions';
import * as Grouping from './Grouping';
import { setHighlightSelectionControls } from '../DisplayPanel/DisplayControls';
import DragHandler from '../utils/DragHandler';
import { NeumeEditInterface } from '../Interfaces';
import * as Contents from './Contents';
import { undoRedoPanel } from '../utils/EditContents';
import { initNavbar } from '../utils/EditControls';
import { getSettings } from '../utils/LocalSettings';
import { UserType } from '../Types';

class DivaEdit implements NeumeEditInterface {
  neonView: NeonView;
  dragHandler: DragHandler;
  insertHandler: InsertHandler;
  constructor(neonView: NeonView) {
    this.neonView = neonView;
    this.initEditMode();
  }

  initEditMode(): void {
    initNavbar(this.neonView);
    document.getElementById('insert_controls').innerHTML +=
      Contents.insertControlsPanel;
    document.getElementById('edit_controls').innerHTML +=
      Contents.editControlsPanel;
    document.getElementById('undoRedo_controls').innerHTML = undoRedoPanel;

    this.dragHandler = new DragHandler(this.neonView, '.active-page > svg');
    this.insertHandler = new InsertHandler(this.neonView, '.active-page > svg');
    bindInsertTabs(this.insertHandler);
    const { insertTab } = getSettings();
    document.getElementById(insertTab).click();
    document.addEventListener('notationtypechange', (evt: CustomEvent) => {
      // Changing the notation type re-renders the page, which replaces the
      // SVG and detaches everything the grouping menu was acting on. Close it
      // rather than leave it pointing at elements that no longer exist.
      Grouping.endGroupingSelection();
      updatePrimitiveTab(evt.detail.type, this.insertHandler);
      updateGroupingTab(evt.detail.type, this.insertHandler);
    });
    updatePrimitiveTab(getSettings().notationType ?? 'square', this.insertHandler);
    Select.setSelectHelperObjects(this.neonView, this.dragHandler);
    this.setSelectListeners();
    SelectOptions.initNeonView(this.neonView);
    initInsertEditControls();
    Select.setSelectStrokeWidth(1);
    initSelectionButtons();
    setHighlightSelectionControls();
    this.neonView.view.addUpdateCallback(this.setSelectListeners.bind(this));
  }

  /**
   * Get the user mode that Neon is in. Either insert, edit, or viewer.
   * @returns {UserType}
   */
  getUserMode(): UserType {
    const { userMode } = getSettings();
    return userMode;
  }

  setSelectListeners(): void {
    Select.clickSelect(
      '.active-page > svg > svg, .active-page > svg > svg use, .active-page > svg > svg rect',
    );
    Select.dragSelect('.active-page svg');
  }
}

export { DivaEdit as default };
