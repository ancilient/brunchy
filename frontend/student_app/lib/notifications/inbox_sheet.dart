import 'package:flutter/material.dart';

import '../state/app_scope.dart';
import '../state/models.dart';
import '../ui/icons.dart';
import '../ui/theme.dart';

Future<void> showNotificationInbox(BuildContext context, {void Function(AppNotification n)? onOpen}) async {
  final s = AppScope.read(context);
  await s.refreshInbox();
  if (!context.mounted) return;
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.white,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
    builder: (ctx) {
      return AnimatedBuilder(
        animation: AppScope.of(ctx),
        builder: (ctx, _) {
          final state = AppScope.of(ctx);
          final items = state.inboxNotifications;
          return SafeArea(
            child: Padding(
              padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const SizedBox(height: 8),
                  Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: C.slate200, borderRadius: BorderRadius.circular(2)))),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 16, 12, 8),
                    child: Row(children: [
                      txt('Notifications', 18, w: w7, font: F.display),
                      const Spacer(),
                      if (state.inboxUnread > 0)
                        Tap(
                          onTap: () => state.markAllInboxRead(),
                          child: txt('Mark all read', 12, w: w6, color: C.brand),
                        ),
                    ]),
                  ),
                  if (items.isEmpty)
                    Padding(
                      padding: const EdgeInsets.all(32),
                      child: Column(children: [
                        const LIcon('Bell', size: 32, color: C.slate300),
                        const SizedBox(height: 12),
                        txt('No notifications yet', 14, w: w6, color: C.slate600),
                        const SizedBox(height: 4),
                        txt('Order updates and offers show up here.', 12, color: C.slate400, align: TextAlign.center),
                      ]),
                    )
                  else
                    Flexible(
                      child: ListView.separated(
                        shrinkWrap: true,
                        itemCount: items.length,
                        separatorBuilder: (_, __) => const Divider(height: 1, color: C.slate100),
                        itemBuilder: (ctx, i) {
                          final n = items[i];
                          final unread = n.readAt == null;
                          return Tap(
                            onTap: () async {
                              await state.markInboxRead(n.id);
                              if (ctx.mounted) Navigator.pop(ctx);
                              onOpen?.call(n);
                            },
                            child: Container(
                              color: unread ? C.orange50.withOpacity(0.35) : Colors.white,
                              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                txt(n.title, 14, w: w7, color: C.slate900),
                                const SizedBox(height: 4),
                                txt(n.body, 12, color: C.slate600),
                              ]),
                            ),
                          );
                        },
                      ),
                    ),
                  const SizedBox(height: 8),
                ],
              ),
            ),
          );
        },
      );
    },
  );
}