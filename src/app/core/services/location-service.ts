import { Injectable } from '@angular/core';
import { Observable, BehaviorSubject, map } from 'rxjs';
import { PathData } from '../models/dataset';
import { insideCircle } from 'geolocation-utils';
import { environment } from 'src/environments/environment';

/** Subset of the browser's GeolocationPosition; also produced by the GPS mock. */
export interface Position {
  timestamp: number;
  coords: Pick<
    GeolocationCoordinates,
    'latitude' | 'longitude' | 'accuracy' | 'altitude' | 'altitudeAccuracy' | 'heading' | 'speed'
  >;
}

@Injectable({
  providedIn: 'root',
})
export class LocationService {
  private permissionGranted: boolean = false;
  public permissionGranted$: BehaviorSubject<boolean> = new BehaviorSubject<boolean>(false);
  public my_position$: BehaviorSubject<Position | null> = new BehaviorSubject<Position | null>(
    null
  );
  /** Code of the last GeolocationPositionError; reset to null by the next valid position. */
  public positionError$: BehaviorSubject<number | null> = new BehaviorSubject<number | null>(null);
  private currentWatchId: number | null = null;
  private mockIntervalId: ReturnType<typeof setInterval> | null = null;

  constructor() {}

  checkPermissionStatus() {
    navigator.geolocation.getCurrentPosition(
      position => {
        console.log('Position obtained for permission check:', position);
        this.permissionGranted$.next(true);
        this.permissionGranted = true;
      },
      error => {
        console.error('Error obtaining position for permission check:', error);
        this.permissionGranted$.next(false);
        this.permissionGranted = false;
      },
      { enableHighAccuracy: false, timeout: 5000, maximumAge: 0 }
    );

    navigator.permissions.query({ name: 'geolocation' }).then(permissionStatus => {
      const isGranted = permissionStatus.state === 'granted';
      this.permissionGranted$.next(isGranted);
      this.permissionGranted = isGranted;
      permissionStatus.addEventListener('change', () => {
        this.permissionGranted$.next(permissionStatus.state === 'granted');
        this.permissionGranted = permissionStatus.state === 'granted';
        console.log('Geolocation permission changed to:', permissionStatus.state);
      });
    });
    return this.permissionGranted$.asObservable();
  }

  /**
   * Starts position updates into `my_position$`. Idempotent: at most one browser watch
   * (or, with `environment.mockGps`, one mock interval) runs at a time.
   */
  startTracking(): void {
    if (environment.mockGps) {
      this.startMock();
      return;
    }
    if (this.currentWatchId !== null) return;
    if (!navigator.geolocation) {
      console.error('Geolocation is not supported by this browser');
      return;
    }

    this.currentWatchId = navigator.geolocation.watchPosition(
      position => {
        if (this.positionError$.value !== null) this.positionError$.next(null);
        this.my_position$.next(position);
      },
      error => {
        // Do NOT call my_position$.error() — that would permanently terminate the BehaviorSubject
        console.error('Browser geolocation error:', error);
        this.positionError$.next(error.code);
        // The browser ends the watch on PERMISSION_DENIED; allow the next startTracking() to retry.
        if (error.code === error.PERMISSION_DENIED && this.currentWatchId !== null) {
          navigator.geolocation.clearWatch(this.currentWatchId);
          this.currentWatchId = null;
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 5000,
      }
    );
  }

  private startMock(): void {
    if (this.mockIntervalId !== null) return;

    const data = PathData;
    let index = 0;

    this.mockIntervalId = setInterval(() => {
      const cur = data[index];
      const next = data[(index + 1) % data.length];
      const heading = this.bearingBetween(cur[0], cur[1], next[0], next[1]);

      this.my_position$.next({
        coords: {
          latitude: cur[0],
          longitude: cur[1],
          accuracy: 5,
          altitude: null,
          altitudeAccuracy: null,
          heading,
          speed: 1.4, // ~5 km/h walking speed
        },
        timestamp: Date.now(),
      });

      index = (index + 1) % data.length;
    }, 800); // slightly faster than real-time for easy testing
  }

  private bearingBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const φ1 = (lat1 * Math.PI) / 180;
    const φ2 = (lat2 * Math.PI) / 180;
    const Δλ = ((lng2 - lng1) * Math.PI) / 180;
    const y = Math.sin(Δλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  }

  setupDistanceObserver(latLng: L.LatLng, radius: number): Observable<boolean> {
    return this.my_position$.pipe(
      map(position => {
        if (position) {
          return insideCircle(position.coords, { lat: latLng.lat, lon: latLng.lng }, radius);
        }
        return false;
      })
    );
  }

  /**
   * Converts heading degrees to compass direction string
   * @param degrees - Heading in degrees (0-360)
   * @returns Compass direction string (N, NNE, NE, ENE, E, etc.)
   */
  degreesToCompass(degrees: number | null | undefined): string {
    if (degrees === null || degrees === undefined || !Number.isFinite(degrees)) {
      return 'unklar';
    }

    // Normalize degrees to 0-360 range
    const normalizedDegrees = ((degrees % 360) + 360) % 360;

    // 16-point compass directions
    const directions = [
      'N', // 0° (North)
      'NNO', // 22.5° (North-Northeast)
      'NO', // 45° (Northeast)
      'ONO', // 67.5° (East-Northeast)
      'O', // 90° (East)
      'OSO', // 112.5° (East-Southeast)
      'SO', // 135° (Southeast)
      'SSO', // 157.5° (South-Southeast)
      'S', // 180° (South)
      'SSW', // 202.5° (South-Southwest)
      'SW', // 225° (Southwest)
      'WSW', // 247.5° (West-Southwest)
      'W', // 270° (West)
      'WNW', // 292.5° (West-Northwest)
      'NW', // 315° (Northwest)
      'NNW', // 337.5° (North-Northwest)
    ];

    // Calculate the index (each direction covers 22.5 degrees)
    const index = Math.round(normalizedDegrees / 22.5) % 16;
    return directions[index];
  }

  /**
   * Gets the current heading as a compass direction string
   * @returns Observable of compass direction string
   */
  getCurrentCompassDirection(): Observable<string> {
    return this.my_position$.pipe(
      map(position => {
        const heading = position?.coords?.heading;
        return this.degreesToCompass(heading);
      })
    );
  }
}
