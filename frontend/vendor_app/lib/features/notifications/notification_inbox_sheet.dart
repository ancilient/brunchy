import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/constants/app_colors.dart';
import '../../services/notification_service.dart';

Future<void> showVendorNotificationInbox(BuildContext context, NotificationService service) async {
  await service.refreshInbox();
  if (!context.mounted) return;
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.white,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
    builder: (ctx) {
      return ListenableBuilder(
        listenable: service,
        builder: (_, __) {
          return SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.grey.shade300, borderRadius: BorderRadius.circular(2)))),
                  const SizedBox(height: 12),
                  Row(children: [
                    const Text('Notifications', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                    const Spacer(),
                    if (service.unread > 0)
                      TextButton(onPressed: service.markAllRead, child: const Text('Mark all read')),
                  ]),
                  const SizedBox(height: 8),
                  if (service.items.isEmpty)
                    const Padding(
                      padding: EdgeInsets.all(24),
                      child: Text('No notifications yet.', textAlign: TextAlign.center),
                    )
                  else
                    Flexible(
                      child: ListView.separated(
                        shrinkWrap: true,
                        itemCount: service.items.length,
                        separatorBuilder: (_, __) => const Divider(height: 1),
                        itemBuilder: (_, i) {
                          final n = service.items[i];
                          return ListTile(
                            title: Text(n.title, style: const TextStyle(fontWeight: FontWeight.w700)),
                            subtitle: Text(n.body),
                            onTap: () async {
                              await service.markRead(n.id);
                              if (ctx.mounted) Navigator.pop(ctx);
                              final billId = n.payload['billId'] as String?;
                              if (billId != null && ctx.mounted) ctx.go('/orders');
                            },
                          );
                        },
                      ),
                    ),
                ],
              ),
            ),
          );
        },
      );
    },
  );
}