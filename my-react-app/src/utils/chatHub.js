import * as signalR from '@microsoft/signalr';
import { api } from './api';

export function createChatHubConnection({ onReceiveMessage, onMessagesRead, onUserTyping, onStateChange } = {}) {
  const connection = new signalR.HubConnectionBuilder()
    .withUrl(api.getSignalRHubUrl(), {
      accessTokenFactory: () => api.getToken() || '',
    })
    .withAutomaticReconnect([0, 2000, 5000, 10000])
    .configureLogging(signalR.LogLevel.Warning)
    .build();

  if (onReceiveMessage) {
    connection.on('ReceiveMessage', onReceiveMessage);
  }
  if (onMessagesRead) {
    connection.on('MessagesRead', onMessagesRead);
  }
  if (onUserTyping) {
    connection.on('UserTyping', onUserTyping);
  }

  connection.onreconnecting(() => onStateChange?.('reconnecting'));
  connection.onreconnected(() => onStateChange?.('connected'));
  connection.onclose(() => onStateChange?.('disconnected'));

  return connection;
}
