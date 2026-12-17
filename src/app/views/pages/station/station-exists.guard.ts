import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { StationData } from 'src/app/core/models/dataset';
import { NotificationService } from 'src/app/core/services/notification.service';

/** Redirects to the map instead of rendering a station page for an unknown id. */
export const stationExistsGuard: CanActivateFn = route => {
  if (StationData.some(s => s.id === route.paramMap.get('id'))) {
    return true;
  }
  inject(NotificationService).showWarning(
    'Station nicht gefunden',
    'Diese Station gibt es nicht. Du bist zurück auf der Karte.'
  );
  return inject(Router).parseUrl('/map');
};
