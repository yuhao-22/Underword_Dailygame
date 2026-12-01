import './launch.css';
import { requestExpandedMode } from '@devvit/client';

document.getElementById('launch-game')!.addEventListener('click', event => {
  const error = document.getElementById('launch-error')!;
  error.hidden = true;
  try {
    // Keep this synchronous so Reddit receives the trusted user gesture.
    requestExpandedMode(event, 'game', { title: 'Underword' });
  } catch {
    error.hidden = false;
  }
});
