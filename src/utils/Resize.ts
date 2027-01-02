import {
  getStaffBBox,
  selectBBox,
  selectStaff,
  selectAll,
} from './SelectTools';
import NeonView from '../NeonView';
import DragHandler from './DragHandler';

import * as d3 from 'd3';
import { EditorAction, ResizeAction } from '../Types';
import { D3Drag, getDragPointer, isOutOfSVGBounds } from './Coordinates';
import { queueNotification } from './Notification';
import {
  applyHandleSizes,
  markHandle,
  setRotateAnchor,
} from './EditHandles';

/**
 * Resize a staff or a syllable text bounding box.
 * For staves, this also supports adjusting the rotate.
 */
type Point = { x: number; y: number; name: number };

/**
 * The points you can click and drag to resize
 */
const PointNames = {
  TopLeft: 0,
  Top: 1,
  TopRight: 2,
  Right: 3,
  BottomRight: 4,
  Bottom: 5,
  BottomLeft: 6,
  Left: 7,
};

function getPoints(
  ulx: number,
  uly: number,
  lrx: number,
  lry: number,
  rotate: number,
): Point[] {
  // Note that arc functions return an angle x in [-pi/2, pi/2].
  let points: Array<Point>;
  // ul is ulx, uly, lr is lrx, lry
  if (rotate >= 0) {
    points = [
      { x: ulx, y: uly, name: PointNames.TopLeft },
      {
        x: (ulx + lrx) / 2,
        y: uly + ((lrx - ulx) / 2) * Math.sin(rotate),
        name: PointNames.Top,
      },
      {
        x: lrx,
        y: uly + (lrx - ulx) * Math.sin(rotate),
        name: PointNames.TopRight,
      },
      {
        x: lrx,
        y: (uly + lry + (lrx - ulx) * Math.sin(rotate)) / 2,
        name: PointNames.Right,
      },
      { x: lrx, y: lry, name: PointNames.BottomRight },
      {
        x: (ulx + lrx) / 2,
        y: lry - ((lrx - ulx) / 2) * Math.sin(rotate),
        name: PointNames.Bottom,
      },
      {
        x: ulx,
        y: lry - (lrx - ulx) * Math.sin(rotate),
        name: PointNames.BottomLeft,
      },
      {
        x: ulx,
        y: (uly + lry - (lrx - ulx) * Math.sin(rotate)) / 2,
        name: PointNames.Left,
      },
    ];
  }
  // Not that
  else {
    const a = (lrx - ulx) * Math.tan(Math.abs(rotate));
    const b = lry - uly - a;
    points = [
      { x: ulx, y: uly + a, name: PointNames.TopLeft },
      { x: (ulx + lrx) / 2, y: uly + a / 2, name: PointNames.Top },
      { x: lrx, y: uly, name: PointNames.TopRight },
      { x: lrx, y: uly + b / 2, name: PointNames.Right },
      { x: lrx, y: uly + b, name: PointNames.BottomRight },
      { x: (ulx + lrx) / 2, y: lry - a / 2, name: PointNames.Bottom },
      { x: ulx, y: lry, name: PointNames.BottomLeft },
      { x: ulx, y: lry - b / 2, name: PointNames.Left },
    ];
  }
  return points;
}

/**
 * Anchor the rotate diamonds to the middle of the right (points[3]) and left
 * (points[7]) sides. Their size and offset from the anchor are applied in CSS
 * pixels by EditHandles; the anchors are plain content coordinates.
 */
function placeRotateHandles(points: Point[]): void {
  const right = document.getElementById('rotateRight');
  const left = document.getElementById('rotateLeft');
  if (right) setRotateAnchor(right, points[3].x, points[3].y, 'right');
  if (left) setRotateAnchor(left, points[7].x, points[7].y, 'left');
}

export function resize(
  element: SVGGraphicsElement,
  neonView: NeonView,
  dragHandler: DragHandler,
): void {
  let ulx: number;
  let uly: number;
  let lrx: number;
  let lry: number;
  let rotate: number;

  let initialUlx: number, initialLrx: number;
  let initialPoint: number[],
    initialUly: number,
    initialLry: number,
    initialY: number,
    initialRectY: number,
    polyLen: number,
    dy: number,
    initialRotate: number;

  drawInitialRect();

  /**
   * Redraw the rectangle with the new bounds
   */
  function redraw(): void {
    const points: Point[] = getPoints(ulx, uly, lrx, lry, rotate);

    const pointString: string = points
      .filter((_elem, index) => {
        return index % 2 === 0;
      })
      .map((elem) => elem.x + ',' + elem.y)
      .join(' ');

    document.querySelector('#resizeRect').setAttribute('points', pointString);

    const textRect = document.querySelector(
      '.syl.selected > .sylTextRect-display',
    );
    if (textRect) {
      textRect.setAttribute('x', String(Math.min(ulx, lrx)));
      textRect.setAttribute('y', String(Math.min(uly, lry)));
      textRect.setAttribute('width', String(Math.abs(lrx - ulx)));
      textRect.setAttribute('height', String(Math.abs(lry - uly)));
    }

    for (const pointName in PointNames) {
      const point: Point = points[PointNames[pointName]];
      d3.select('#p-' + pointName)
        .filter('.resizePoint')
        .attr('cx', point.x)
        .attr('cy', point.y);
    }

    placeRotateHandles(points);
  }

  /**
   * Draw the initial rectangle around the element
   * and add the listeners to support dragging to resize.
   */
  function drawInitialRect(): void {
    if (element === null) return;

    d3.selectAll('.resizePoint').remove();
    d3.selectAll('#resizeRect').remove();
    d3.selectAll('.rotatePoint').remove();

    // if it's a boundingbox just get the coordinates
    if (element.classList.contains('syl')) {
      const rect = element.querySelector('.sylTextRect-display');
      if (rect === null) {
        console.warn(
          "Tried to draw resize rect for a sylTextRect that doesn't exist (or isn't displaying)",
        );
        return;
      }
      ulx = Number(rect.getAttribute('x'));
      uly = Number(rect.getAttribute('y'));
      lrx = +ulx + +rect.getAttribute('width');
      lry = +uly + +rect.getAttribute('height');

      rotate = 0;
    }

    // if it's a staff use the paths to get it's boundingbox
    if (element.classList.contains('staff')) {
      const bbox = getStaffBBox(element);
      ulx = bbox.ulx;
      uly = bbox.uly;
      lrx = bbox.lrx;
      lry = bbox.lry;

      const coordinates: number[] = element
        .querySelector('path')
        .getAttribute('d')
        .match(/\d+/g)
        .map((element) => Number(element));
      rotate = Math.atan(
        (coordinates[3] - coordinates[1]) / (coordinates[2] - coordinates[0]),
      );
    }

    (initialUlx = ulx),
      (initialUly = uly),
      (initialLrx = lrx),
      (initialLry = lry);

    let whichPoint: string;

    const points = getPoints(ulx, uly, lrx, lry, rotate);

    polyLen = points[2].x - points[0].x;

    const pointString = points
      .filter((_, index) => index % 2 === 0)
      .map((elem) => elem.x + ',' + elem.y)
      .join(' ');

    d3.select('#' + element.id)
      .append('polygon')
      .attr('points', pointString)
      .attr('id', 'resizeRect')
      .attr('stroke', 'black')
      .attr('fill', 'none')
      .style('cursor', 'move')
      .each(function () {
        markHandle(this as Element, 'frame');
      });

    for (const pointName in PointNames) {
      const point: Point = points[PointNames[pointName]];
      d3.select(element.viewportElement)
        .append('circle')
        .attr('cx', point.x)
        .attr('cy', point.y)
        .attr('stroke', 'black')
        .attr('fill', '#0099ff')
        .attr('class', 'resizePoint')
        .attr('id', 'p-' + pointName)
        .each(function () {
          markHandle(this as Element, 'point');
        });
    }

    applyHandleSizes();

    // do it as a loop instead of selectAll so that you can easily know which point was
    for (const name in PointNames) {
      d3.select('#p-' + name)
        .filter('.resizePoint')
        .call(
          d3
            .drag()
            .on('start', () => {
              resizeStart(name);
            })
            .on('drag', resizeDrag)
            .on('end', resizeEnd.bind(this)),
        );
    }

    if (element.classList.contains('staff')) {
      for (const id of ['rotateRight', 'rotateLeft']) {
        d3.select('#' + element.id)
          .append('polygon')
          .attr('id', id)
          .attr('stroke', 'black')
          .attr('fill', '#0099ff')
          .attr('class', 'rotatePoint')
          .each(function () {
            markHandle(this as Element, 'rotate');
          });
      }
      placeRotateHandles(points);

      d3.select('#rotateLeft').call(
        d3
          .drag()
          .on('start', rotateStart)
          .on('drag', rotateDragLeft)
          .on('end', rotateEnd),
      );

      d3.select('#rotateRight').call(
        d3
          .drag()
          .on('start', rotateStart)
          .on('drag', rotateDragRight)
          .on('end', rotateEnd),
      );
    }

    function resizeStart(name: string): void {
      whichPoint = name;
      const point = points.find((point) => point.name === PointNames[name]);
      initialPoint = [point.x, point.y];
      initialUly = uly;
      initialLry = lry;
    }

    function resizeDrag(this: Element, event: D3Drag): void {
      const currentPoint = getDragPointer(event, this);
      switch (PointNames[whichPoint]) {
        case PointNames.TopLeft:
          ulx = currentPoint[0];
          uly = currentPoint[1];
          break;
        case PointNames.Top:
          uly = currentPoint[1] - ((lrx - ulx) * Math.tan(rotate)) / 2;
          break;
        case PointNames.TopRight:
          lrx = currentPoint[0];
          uly = currentPoint[1] - (lrx - ulx) * Math.tan(rotate);
          break;
        case PointNames.Right:
          lrx = currentPoint[0];
          lry =
            initialLry + (currentPoint[0] - initialPoint[0]) * Math.tan(rotate);
          break;
        case PointNames.BottomRight:
          lrx = currentPoint[0];
          lry = currentPoint[1];
          break;
        case PointNames.Bottom:
          lry = currentPoint[1] + ((lrx - ulx) * Math.tan(rotate)) / 2;
          break;
        case PointNames.BottomLeft:
          ulx = currentPoint[0];
          lry = currentPoint[1] + (lrx - ulx) * Math.tan(rotate);
          break;
        case PointNames.Left:
          ulx = currentPoint[0];
          uly =
            initialUly + (currentPoint[0] - initialPoint[0]) * Math.tan(rotate);
          break;
        default:
          console.error(
            "Something that wasn't a side of the rectangle was dragged. This shouldn't happen.",
          );
      }
      redraw();
    }

    function resizeEnd(): void {
      if (
        isOutOfSVGBounds(ulx, uly, element) ||
        isOutOfSVGBounds(lrx, lry, element)
      ) {
        (ulx = initialUlx),
          (uly = initialUly),
          (lrx = initialLrx),
          (lry = initialLry);
        redraw();

        return queueNotification(
          '[FAIL] Glyphs were placed out of bounds! Resize action failed.',
          'error',
        );
      }

      const editorAction: ResizeAction = {
        action: 'resize',
        param: {
          elementId: element.id,
          ulx: ulx,
          uly: uly,
          lrx: lrx,
          lry: lry,
        },
      };

      neonView
        .edit(editorAction, neonView.view.getCurrentPageURI())
        .then(async (result) => {
          if (result) {
            await neonView.updateForCurrentPage();
          }
          element = document.querySelector(`#${element.id}`);
          (ulx = undefined),
            (uly = undefined),
            (lrx = undefined),
            (lry = undefined);
          drawInitialRect();

          if (element.classList.contains('syl')) {
            selectBBox(
              element.querySelector('.sylTextRect-display'),
              dragHandler,
              this,
            );
          } else {
            selectAll(
              [document.querySelector(`#${element.id}`)],
              neonView,
              dragHandler,
            );
            const moreEdit = document.querySelector('moreEdit');

            if (moreEdit) {
              moreEdit.innerHTML = '';
              moreEdit.parentElement.classList.add('hidden');
            }
          }
        });
    }

    // ROTATE
    function rotateStart(this: Element, event: D3Drag): void {
      const which = event.sourceEvent.target.id;
      initialY = getDragPointer(event, this)[1];
      initialLry = lry;
      initialUly = uly;
      initialRectY = which === 'rotateRight' ? lry : uly;
      initialRotate = rotate;
    }

    function rotateDragLeft(this: Element, event: D3Drag): void {
      const currentY = getDragPointer(event, this)[1];
      const temp = currentY - initialY;
      const tempRotate = initialRotate - Math.atan(temp / polyLen);
      if (tempRotate > -0.2 && tempRotate < 0.2) {
        dy = temp;
        uly = initialRectY + dy;
        rotate = tempRotate;
        if (rotate >= 0) {
          uly =
            dy +
            points.filter((point) => point.name === PointNames.TopLeft)[0].y;
          lry = points.filter(
            (point) => point.name === PointNames.BottomRight,
          )[0].y;
        } else {
          uly = points.filter((point) => point.name === PointNames.TopRight)[0]
            .y;
          lry =
            dy +
            points.filter((point) => point.name === PointNames.BottomLeft)[0].y;
        }
      }
      redraw();
    }

    function rotateDragRight(this: Element, event: D3Drag): void {
      const currentY = getDragPointer(event, this)[1];
      const temp = currentY - initialY;
      const tempRotate = initialRotate + Math.atan(temp / polyLen);
      if (tempRotate > -0.2 && tempRotate < 0.2) {
        dy = temp;
        rotate = tempRotate;
        if (rotate >= 0) {
          lry =
            dy +
            points.filter((point) => point.name === PointNames.BottomRight)[0]
              .y;
          uly = points.filter((point) => point.name === PointNames.TopLeft)[0]
            .y;
        } else {
          uly =
            dy +
            points.filter((point) => point.name === PointNames.TopRight)[0].y;
          lry = points.filter(
            (point) => point.name === PointNames.BottomLeft,
          )[0].y;
        }
      }
      redraw();
    }

    function rotateEnd(): void {
      if (dy === undefined) {
        dy = 0;
      }

      if (
        isOutOfSVGBounds(ulx, uly, element) ||
        isOutOfSVGBounds(lrx, lry, element)
      ) {
        document.querySelectorAll('.resizePoint').forEach((el) => el.remove());
        document.querySelectorAll('#resizeRect').forEach((el) => el.remove());
        document.querySelectorAll('.rotatePoint').forEach((el) => el.remove());

        element = document.getElementById(
          element.id,
        ) as unknown as SVGGraphicsElement;
        ulx = undefined;
        uly = undefined;
        lrx = undefined;
        lry = undefined;
        dy = undefined;
        drawInitialRect();
        if (element.classList.contains('syl')) {
          selectBBox(
            element.querySelector('.sylTextRect-display'),
            dragHandler,
            this,
          );
        } else {
          selectStaff(element, dragHandler);
        }

        return queueNotification(
          '[FAIL] Glyphs were placed out of bounds! Rotate action failed.',
          'error',
        );
      }

      const editorAction: EditorAction = {
        action: 'resizeRotate',
        param: {
          elementId: element.id,
          ulx: ulx,
          uly: uly,
          lrx: lrx,
          lry: lry,
          rotate: (rotate * 180) / Math.PI,
        },
      };
      neonView
        .edit(editorAction, neonView.view.getCurrentPageURI())
        .then(async (result) => {
          if (result) {
            await neonView.updateForCurrentPage();
          }
          element = document.getElementById(
            element.id,
          ) as unknown as SVGGraphicsElement;
          (ulx = undefined),
            (uly = undefined),
            (lrx = undefined),
            (lry = undefined);
          dy = undefined;
          drawInitialRect();

          if (element.classList.contains('syl')) {
            selectBBox(
              element.querySelector('.sylTextRect-display'),
              dragHandler,
              this,
            );
          } else {
            selectStaff(element, dragHandler);
          }
        });
    }
  }
}
