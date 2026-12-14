import { Fragment } from 'react';
import Icon from './Icon';

const MAX_DOTS = 7;

/**
 * The signature visual: your place in line, moving toward the doctor's door.
 *
 *   [You] ── ● ● ● ── [Now serving 12] ── [Room 101]
 *
 * People ahead render as dots; when someone is called their dot drops out and the
 * lane closes up, so progress is visible at a glance.
 */
export default function QueueLane({ ahead, nowServing, room, yourToken, state = 'waiting' }) {
  const shown = Math.min(ahead, MAX_DOTS);
  const overflow = ahead - shown;
  const done = state === 'turn';

  return (
    <div className={`lane ${done ? 'lane--done' : ''}`} role="img" aria-label={laneLabel({ ahead, nowServing, room, done })}>
      <div className="lane__track" aria-hidden="true">
        <div className="lane__stop lane__stop--you">
          <span className="lane__you">{yourToken}</span>
          <span className="lane__caption">You</span>
        </div>

        <div className="lane__people">
          {overflow > 0 && <span className="lane__more">+{overflow}</span>}
          {Array.from({ length: shown }, (_, i) => (
            <Fragment key={ahead - i}>
              <span className="lane__dot" style={{ '--i': i }} />
            </Fragment>
          ))}
          {ahead === 0 && !done && <span className="lane__clear">Next in line</span>}
        </div>

        {!done && (
          <div className="lane__stop">
            <span className="lane__serving">{nowServing ?? '–'}</span>
            <span className="lane__caption">{nowServing ? 'Now serving' : 'Not started'}</span>
          </div>
        )}

        <div className="lane__stop lane__stop--door">
          <span className="lane__door">
            <Icon name={done ? 'check' : 'door'} size={22} />
          </span>
          <span className="lane__caption">{room}</span>
        </div>
      </div>
    </div>
  );
}

function laneLabel({ ahead, nowServing, room, done }) {
  if (done) return `It's your turn. Go to ${room}.`;
  return `${ahead} ${ahead === 1 ? 'person' : 'people'} ahead of you. Now serving token ${nowServing ?? 'none yet'} in ${room}.`;
}
