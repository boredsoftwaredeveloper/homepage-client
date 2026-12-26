import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { credentialsInterceptor } from '../interceptors/credentials.interceptor';
import { environment } from '../../environments/environment';
import { LabsWarmupService } from './labs-warmup.service';

describe('LabsWarmupService', () => {
  const csrfUrl = `${environment.apiGatewayUrl}/csrf`;
  const computeUrl = `${environment.expenses.apiBase}/guest/compute`;
  const csrf = { headerName: 'X-XSRF-TOKEN', parameterName: '_csrf', token: 'tok-1' };
  let warmup: LabsWarmupService;
  let http: HttpTestingController;

  beforeEach(() => {
    // The portal's real interceptor: what the gateway asks of a POST is part of what is being held to.
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([credentialsInterceptor])), provideHttpClientTesting()],
    });
    warmup = TestBed.inject(LabsWarmupService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends an empty ledger to the anonymous calculator, with the session cookie and the CSRF token the gateway wants', () => {
    warmup.warm();

    http.expectOne(csrfUrl).flush(csrf);
    const request = http.expectOne(computeUrl);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ selfRef: 'me', people: [], groups: [] });
    expect(request.request.withCredentials).toBeTrue();
    expect(request.request.headers.get('X-XSRF-TOKEN')).toBe('tok-1');
    request.flush({ groups: [], people: [], totals: [] });
  });

  it('asks once per page view, however often it is called', () => {
    warmup.warm();
    warmup.warm();
    http.expectOne(csrfUrl).flush(csrf);
    http.expectOne(computeUrl).flush({ groups: [], people: [], totals: [] });

    warmup.warm();

    http.expectNone(csrfUrl);
    http.expectNone(computeUrl);
  });

  it('swallows a failure and does not try again', async () => {
    warmup.warm();
    http.expectOne(csrfUrl).flush(csrf);

    http.expectOne(computeUrl).flush('', { status: 503, statusText: 'Service Unavailable' });
    // An error nobody handles is thrown on the next tick of the event loop; letting it pass here is what would fail this spec.
    await new Promise<void>((resolve) => setTimeout(resolve));
    warmup.warm();

    http.expectNone(computeUrl);
  });
});
