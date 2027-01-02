type NotificationModule = typeof import('../src/utils/Notification');
let Notifications: NotificationModule;

beforeEach(() => {
  // The module keeps the notifications it has shown, including ones already
  // dismissed, so each test needs its own copy.
  jest.resetModules();
  Notifications = require('../src/utils/Notification');
  document.body.innerHTML =
        '<div id="notification-content">' +
        '</div>';
});

afterEach(() => {
  document.body.innerHTML = '';
});

test('Ensure notification displays and can be dismissed', () => {
  Notifications.queueNotification('Test');
  expect(document.getElementsByClassName('neon-notification')[0].innerHTML).toBe('Test');
  document.getElementsByClassName('neon-notification')[0].dispatchEvent(new MouseEvent('click'));
  expect(document.getElementsByClassName('neon-notification').length).toBe(0);
});

test('Ensure maximum number of notifications is not exceeded', () => {
  expect(document.getElementsByClassName('neon-notification').length).toBe(0);
  // Queue the maximum number of notifications, ensure they all appear
  Notifications.queueNotification('Test 1');
  Notifications.queueNotification('Test 2');
  Notifications.queueNotification('Test 3');
  expect(document.getElementsByClassName('neon-notification').length).toBe(3);
  Notifications.queueNotification('Test 4');
  expect(document.getElementsByClassName('neon-notification').length).toBe(3);
});

test('Ensure at most one \'Mode\' notification appears', () => {
  expect(document.getElementsByClassName('neon-notification').length).toBe(0);
  Notifications.queueNotification('Edit Mode');
  expect(document.getElementsByClassName('neon-notification')[0].innerHTML).toBe('Edit Mode');
  // The new one takes the place of the old one
  Notifications.queueNotification('Insert Mode');
  expect(document.getElementsByClassName('neon-notification')[0].innerHTML).toBe('Insert Mode');
  expect(document.getElementsByClassName('neon-notification').length).toBe(1);
  // Make sure another notification will still appear
  Notifications.queueNotification('Something Else');
  expect(document.getElementsByClassName('neon-notification').length).toBe(2);
});

export {};
