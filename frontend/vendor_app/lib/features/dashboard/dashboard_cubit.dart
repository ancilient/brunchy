import 'package:flutter_bloc/flutter_bloc.dart';
import '../../data/repositories/dashboard_repository.dart';
import '../../data/models/dashboard_period.dart';
import '../../core/errors/app_exception.dart';
import 'dashboard_state.dart';

class DashboardCubit extends Cubit<DashboardState> {
  final DashboardRepository _dashboardRepository;

  DashboardCubit(this._dashboardRepository) : super(const DashboardInitial());

  Future<void> loadDashboard({required String stallId, required DashboardPeriod period}) async {
    emit(DashboardLoading(period));
    try {
      // [API-018] GET /stalls/{stallId}/dashboard?period=...
      final stats = await _dashboardRepository.getDashboard(stallId: stallId, period: period);
      emit(DashboardLoaded(stats: stats, period: period, chartMetric: ChartMetric.revenue));
    } on AppException catch (e) {
      emit(DashboardError(message: e.message, period: period));
    } catch (_) {
      emit(DashboardError(message: 'Failed to load dashboard.', period: period));
    }
  }

  Future<void> changePeriod({required String stallId, required DashboardPeriod period}) async {
    loadDashboard(stallId: stallId, period: period);
  }

  void changeChartMetric(ChartMetric metric) {
    final s = state;
    if (s is DashboardLoaded) {
      emit(DashboardLoaded(stats: s.stats, period: s.period, chartMetric: metric));
    }
  }

  /// Reloads the shown period without the loading shimmer (e.g. each time the Dashboard tab is opened), so sales
  /// from orders collected since the last load show up straight away.
  Future<void> refresh({required String stallId}) async {
    final s = state;
    if (s is! DashboardLoaded) {
      return retry(stallId: stallId);
    }
    try {
      final stats = await _dashboardRepository.getDashboard(stallId: stallId, period: s.period);
      final now = state;
      // Skip if the period was changed while this was loading.
      if (now is DashboardLoaded && now.period == s.period) {
        emit(DashboardLoaded(stats: stats, period: s.period, chartMetric: now.chartMetric));
      }
    } catch (_) {
      // Keep the figures already on screen; the pull-to-refresh and the refresh button still report errors.
    }
  }

  Future<void> retry({required String stallId}) async {
    final s = state;
    final period = s is DashboardError ? s.period : DashboardPeriod.today;
    loadDashboard(stallId: stallId, period: period);
  }
}

