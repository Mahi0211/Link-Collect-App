using System.Net;
using System.Text.Json;
using LinkCollect.Application.Common.Exceptions;

namespace LinkCollect.Api.Middleware;

public class GlobalExceptionHandlerMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<GlobalExceptionHandlerMiddleware> _logger;
    private readonly IHostEnvironment _environment;

    public GlobalExceptionHandlerMiddleware(
        RequestDelegate next,
        ILogger<GlobalExceptionHandlerMiddleware> logger,
        IHostEnvironment environment)
    {
        _next = next;
        _logger = logger;
        _environment = environment;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "An unhandled exception occurred: {Message}", ex.Message);
            await HandleExceptionAsync(context, ex, _environment.IsDevelopment());
        }
    }

    private static Task HandleExceptionAsync(HttpContext context, Exception exception, bool includeExceptionDetails)
    {
        context.Response.ContentType = "application/json";

        var baseEx = exception.GetBaseException();
        var errorDetail = baseEx != null && baseEx != exception && !string.IsNullOrWhiteSpace(baseEx.Message)
            ? $"{exception.Message} (Details: {baseEx.Message})"
            : exception.Message;

        var fallbackServerMessage = includeExceptionDetails && !string.IsNullOrWhiteSpace(errorDetail)
            ? errorDetail
            : "An unexpected error occurred on the server.";

        var (statusCode, message) = exception switch
        {
            NotFoundException notFound => (HttpStatusCode.NotFound, notFound.Message),
            BadRequestException badRequest => (HttpStatusCode.BadRequest, badRequest.Message),
            UnauthorizedException unauthorized => (HttpStatusCode.Unauthorized, unauthorized.Message),
            UnauthorizedAccessException unauthorizedAccess => (HttpStatusCode.Unauthorized, unauthorizedAccess.Message),
            _ => (HttpStatusCode.InternalServerError, fallbackServerMessage)
        };

        context.Response.StatusCode = (int)statusCode;

        var response = new
        {
            statusCode = (int)statusCode,
            message,
            timestamp = DateTime.UtcNow
        };

        var json = JsonSerializer.Serialize(response, new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        });

        return context.Response.WriteAsync(json);
    }
}
