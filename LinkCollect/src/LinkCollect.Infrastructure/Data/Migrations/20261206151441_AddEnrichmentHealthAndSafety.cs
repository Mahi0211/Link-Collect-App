using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LinkCollect.Infrastructure.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddEnrichmentHealthAndSafety : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CanonicalUrlHash",
                table: "Links",
                type: "varchar(64)",
                maxLength: 64,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<bool>(
                name: "IsAlive",
                table: "Links",
                type: "tinyint(1)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "KeyTopicsJson",
                table: "Links",
                type: "longtext",
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<DateTime>(
                name: "LastCheckedAt",
                table: "Links",
                type: "datetime(6)",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "LastHttpStatus",
                table: "Links",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SafetyNotes",
                table: "Links",
                type: "varchar(500)",
                maxLength: 500,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<string>(
                name: "SafetyStatus",
                table: "Links",
                type: "varchar(32)",
                maxLength: 32,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.AddColumn<DateTime>(
                name: "SummarizedAt",
                table: "Links",
                type: "datetime(6)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Summary",
                table: "Links",
                type: "longtext",
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            migrationBuilder.CreateIndex(
                name: "IX_Links_UserId_CanonicalUrlHash",
                table: "Links",
                columns: new[] { "UserId", "CanonicalUrlHash" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Links_UserId_CanonicalUrlHash",
                table: "Links");

            migrationBuilder.DropColumn(
                name: "CanonicalUrlHash",
                table: "Links");

            migrationBuilder.DropColumn(
                name: "IsAlive",
                table: "Links");

            migrationBuilder.DropColumn(
                name: "KeyTopicsJson",
                table: "Links");

            migrationBuilder.DropColumn(
                name: "LastCheckedAt",
                table: "Links");

            migrationBuilder.DropColumn(
                name: "LastHttpStatus",
                table: "Links");

            migrationBuilder.DropColumn(
                name: "SafetyNotes",
                table: "Links");

            migrationBuilder.DropColumn(
                name: "SafetyStatus",
                table: "Links");

            migrationBuilder.DropColumn(
                name: "SummarizedAt",
                table: "Links");

            migrationBuilder.DropColumn(
                name: "Summary",
                table: "Links");
        }
    }
}
