import { Component, inject, OnInit, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import * as L from 'leaflet';
import {
  IonContent,
  IonHeader,
  IonTitle,
  IonToolbar,
  IonButtons,
  IonBackButton,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardContent,
  IonIcon,
  IonButton,
} from '@ionic/angular/standalone';
import { Station } from 'src/app/core/models/station.model';
import { StationData, QuestionData } from 'src/app/core/models/dataset';
import { ActivatedRoute } from '@angular/router';
import { MultipleChoiceQuestion, Question } from 'src/app/core/models/questions.model';
import { map, Observable, takeWhile } from 'rxjs';
import { LocationService } from 'src/app/core/services/location-service';
import { headingTo, insideCircle } from 'geolocation-utils';
import { QuestionCardComponent } from '../../components/question-card/question-card.component';
import { GameService } from 'src/app/core/services/game-service';
import { StarsAnimationComponent } from '../../components/animations/stars/stars-animation.component';

/** Directions shown on the distance card; walking/arrow are null while the travel heading is unknown. */
interface StationDirection {
  toStation: string;
  walking: string | null;
  /** CSS rotation for the `navigate` icon, relative to the walking direction. */
  arrowRotation: number | null;
}

@Component({
  selector: 'app-station',
  templateUrl: './station.page.html',
  styleUrls: ['./station.page.scss'],
  standalone: true,
  imports: [
    IonContent,
    IonHeader,
    IonTitle,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonIcon,
    IonButton,
    CommonModule,
    FormsModule,
    RouterModule,
    QuestionCardComponent,
    StarsAnimationComponent,
  ],
})
export class StationPage implements OnInit {
  station: Station;
  question: Question | undefined;
  direction: Observable<StationDirection | null> = new Observable<StationDirection | null>();
  distanceToStation: Observable<number> = new Observable<number>();
  inRadius!: Signal<boolean>;
  showQuestionCard: boolean = true;
  successAnimationDone: boolean = false;
  questionAnsweredSuccessfully: boolean = false;

  // Dependency injections
  private route = inject(ActivatedRoute);
  private locationService = inject(LocationService);
  private gameService = inject(GameService);

  constructor() {
    // stationExistsGuard guarantees a known id.
    const stationId = this.route.snapshot.paramMap.get('id');
    this.station = StationData.find(s => s.id === stationId)!;
    this.question = QuestionData[this.station.id];
    if (this.gameService.isStationSolved(this.station)) {
      this.questionAnsweredSuccessfully = true;
      this.successAnimationDone = true;
      this.showQuestionCard = false;
    }
    // Icons are now preloaded in AppComponent
    this.setupDistanceObserver();
  }

  ngOnInit() {
    console.log('Station loaded:', this.station);
  }

  // getQuestionOptions(): string[] {
  //   if (
  //     this.station?.question &&
  //     this.station.question instanceof MultipleChoiceQuestion
  //   ) {
  //     return this.station.question.options;
  //   }
  //   return [];
  // }

  setupDistanceObserver() {
    let station_pos = L.latLng(this.station.positionLat, this.station.positionLng);
    // Needed here too: on reload or direct link to /station/:id the map never starts tracking.
    this.locationService.startTracking();
    const position$ = this.locationService.my_position$;

    this.distanceToStation = position$.pipe(
      map(position =>
        position
          ? station_pos.distanceTo(L.latLng(position.coords.latitude, position.coords.longitude))
          : Infinity
      )
    );
    // Latches: once reached, the question stays open even if GPS drifts back outside the radius.
    this.inRadius = toSignal(
      position$.pipe(
        map(
          position =>
            position !== null &&
            insideCircle(
              { lat: position.coords.latitude, lon: position.coords.longitude },
              { lat: this.station.positionLat, lon: this.station.positionLng },
              this.station.radius
            )
        ),
        takeWhile(inRadius => !inRadius, true)
      ),
      { initialValue: false }
    );
    this.direction = position$.pipe(
      map(position => {
        if (!position) return null;
        const bearing = headingTo(
          { lat: position.coords.latitude, lon: position.coords.longitude },
          { lat: this.station.positionLat, lon: this.station.positionLng }
        );
        // Geolocation reports heading as null (unknown) or NaN (standing still).
        const heading = position.coords.heading;
        const walking = heading !== null && Number.isFinite(heading) ? heading : null;
        return {
          toStation: this.locationService.degreesToCompass(bearing),
          walking: walking === null ? null : this.locationService.degreesToCompass(walking),
          // The icon itself points north-east, hence the -45° offset.
          arrowRotation: walking === null ? null : bearing - walking - 45,
        };
      })
    );
  }
  handleAnswerSubmission(event: any) {
    console.log('Answer submitted for station', this.station.id, ':', event);
    if (event.isCorrect) {
      this.gameService.solveStation(this.station);
      this.questionAnsweredSuccessfully = true;
    }
  }

  setAnimationDone(event: boolean) {
    console.log('Animation done event received:', event);
    this.successAnimationDone = event;
  }
}
