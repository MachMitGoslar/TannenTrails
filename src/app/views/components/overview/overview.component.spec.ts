import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Firestore } from '@angular/fire/firestore';
import { BehaviorSubject } from 'rxjs';
import { ProgressModalService } from 'src/app/core/services/progress-modal.service';
import { LocationService } from 'src/app/core/services/location-service';

import { OverviewComponent } from './overview.component';

describe('OverviewComponent', () => {
  let component: OverviewComponent;
  let fixture: ComponentFixture<OverviewComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [OverviewComponent],
      providers: [
        provideRouter([]),
        { provide: Firestore, useValue: {} },
        // Real service starts an endless GPS mock interval that waitForAsync would wait on forever.
        {
          provide: LocationService,
          useValue: {
            startTracking: jasmine.createSpy('startTracking'),
            my_position$: new BehaviorSubject(null),
          },
        },
        {
          provide: ProgressModalService,
          useValue: {
            openProgressModal: jasmine
              .createSpy('openProgressModal')
              .and.returnValue(Promise.resolve()),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OverviewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
